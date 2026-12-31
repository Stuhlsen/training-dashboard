/* ============================================================
   FEATURES/EQUIPMENT/SERVICE-VIEW-MODEL.TS — Servicebuch: Masken-Logik,
   Texte, Storno und Fällig-Liste (Fahrplan 35 E5). Kein DOM, kein I/O.
   ============================================================ */

import type { PartMove, ServiceDraft, SwapDraft } from "../../api/hooks/useServiceBook";
import type { Equipment } from "../../api/supabase/equipment";
import type { EquipmentInterval } from "../../api/supabase/equipment-intervals";
import type {
  ServiceEntry,
  ServiceEntryKind,
  ServiceEntryPatch,
  ServiceItemInput,
} from "../../api/supabase/equipment-service-log";
import { TASKS_BY_PART_TYPE } from "../../core/equipment-defaults.js";
import { intervalsResetBy } from "../../core/equipment-wear.js";
import { fmtDateFull } from "../../core/format.js";
import { PART_LABELS, TASK_LABELS } from "./equipment-tasks";
import type { DeviceView, EquipmentItemView } from "./equipment-types";
import { formatKm, formatNumber, parseNumber, partSubtitle, taskLabel, type PartChoice } from "./equipment-view-model";
import { EMPTY_TYRE, tyreChoiceOf, tyreError, tyreFields } from "./tyre";

export const KIND_LABELS: Record<ServiceEntryKind, string> = { care: "Pflege", swap: "Tausch", workshop: "Werkstatt" };

/** Arbeiten am ganzen Rad, ohne einzelnes Teil. */
export const WHOLE_BIKE_TASKS = ["clean", "inspect", "check_torque", "custom"];

export type SwapNext = "same" | "other" | "stock" | "none";

export interface SwapForm extends Omit<PartChoice, "partType"> {
  /** Teil-ID, `type:<Art>` für einen leeren Platz, "" = noch nichts gewählt. */
  slot: string;
  next: SwapNext;
  stockId: string;
  removedTo: "stock" | "archive";
}

/** Angaben zum Vorgang, die man auch später noch ändern kann. */
export interface EntryForm {
  date: string;
  /** null = unverändert der berechnete Stand. */
  odometer: string | null;
  workshopName: string;
  cost: string;
  note: string;
}

export interface ServiceForm extends EntryForm {
  kind: ServiceEntryKind;
  bikeTasks: string[];
  /** Je Teil die gewählten Arbeiten; eigene Erinnerungen als `custom:<ID>`. */
  care: Record<string, string[]>;
  /** Erinnerungen, die trotz passender Arbeit weiterzählen sollen. */
  skipped: string[];
  swaps: SwapForm[];
}

export interface ServiceContext {
  device: Equipment;
  /** Am Gerät verbaut. */
  parts: Equipment[];
  stock: Equipment[];
  intervals: EquipmentInterval[];
  entries: ServiceEntry[];
  todayISO: string;
}

const EMPTY_SLOT = "type:";

export const newSwap = (slot: string): SwapForm => ({
  slot,
  next: slot.startsWith(EMPTY_SLOT) ? "stock" : "same",
  stockId: "",
  removedTo: "archive",
  brand: "",
  model: "",
  variant: "",
  catalogId: null,
  query: "",
  ...EMPTY_TYRE,
});

export const serviceForm = (kind: ServiceEntryKind, todayISO: string, swapPartId = ""): ServiceForm => ({
  kind,
  date: todayISO,
  odometer: null,
  workshopName: "",
  cost: "",
  note: "",
  bikeTasks: [],
  care: {},
  skipped: [],
  swaps: [newSwap(swapPartId)],
});

const byId = <T extends { id: string }>(items: T[], id: string | null): T | undefined => items.find((item) => item.id === id);
const isReplace = (item: { task: string }) => item.task === "replace";
const isText = (text: string | false): text is string => text !== false;

/* ── Pflege ────────────────────────────────────────────────── */

const CUSTOM_PREFIX = "custom:";

/** Arbeiten zum Antippen. „Tauschen" fehlt: dafür gibt es den Tausch. */
export function careChoices(part: Equipment, intervals: EquipmentInterval[]): Array<[key: string, label: string]> {
  const tasks: string[] = TASKS_BY_PART_TYPE[part.partType ?? "custom"] ?? TASKS_BY_PART_TYPE.custom;
  const own = intervals.filter((i) => i.equipmentId === part.id && i.task === "custom");
  return [
    ...tasks.filter((task) => task !== "replace" && task !== "custom").map((task): [string, string] => [task, TASK_LABELS[task]]),
    ...own.map((i): [string, string] => [CUSTOM_PREFIX + i.id, taskLabel(i)]),
    ["custom", TASK_LABELS.custom],
  ];
}

const hasCare = (form: ServiceForm) => form.kind !== "swap";

/** Gewählte Arbeiten mit den Erinnerungen, die sie erledigen — jede
 *  Erinnerung nur einmal, auch wenn zwei Arbeiten passen. */
function careRows(form: ServiceForm, { parts, intervals }: ServiceContext) {
  const assigned = new Set<string>();
  return Object.entries(form.care).flatMap(([partId, keys]) => {
    const part = byId(parts, partId);
    if (!part || !hasCare(form)) return [];
    // Genau passende zuerst, damit „prüfen" nicht unter „erneuern" landet.
    return keys.map((key) => {
      const isOwn = key.startsWith(CUSTOM_PREFIX);
      const task = isOwn ? "custom" : key;
      const candidates = isOwn ? [key.slice(CUSTOM_PREFIX.length)] : intervalsResetBy(task, part, intervals);
      const isTakenElsewhere = (id: string) =>
        keys.some((other) => other !== key && other === intervals.find((i) => i.id === id)?.task);
      const resets = candidates.filter((id) => !assigned.has(id) && !isTakenElsewhere(id));
      resets.forEach((id) => assigned.add(id));
      return { partId, task, resets };
    });
  });
}

/** „Zählt neu ab" — vorgeschlagen, einzeln abwählbar. */
export function resetChoices(form: ServiceForm, context: ServiceContext) {
  return careRows(form, context)
    .flatMap(({ resets }) => resets)
    .flatMap((id) => {
      const interval = byId(context.intervals, id);
      const part = interval && byId(context.parts, interval.equipmentId);
      return interval && part ? [{ interval, part, checked: !form.skipped.includes(id) }] : [];
    });
}

function careItems(form: ServiceForm, context: ServiceContext): ServiceItemInput[] {
  const whole = (hasCare(form) ? form.bikeTasks : []).map((task) => ({
    equipmentId: context.device.id,
    task,
    resetsIntervalId: null,
  }));
  const single = careRows(form, context).flatMap(({ partId, task, resets }) => {
    const kept = resets.filter((id) => !form.skipped.includes(id));
    return (kept.length > 0 ? kept : [null]).map((id) => ({ equipmentId: partId, task, resetsIntervalId: id }));
  });
  return [...whole, ...single];
}

/* ── Tausch ────────────────────────────────────────────────── */

const withSubtitle = (part: Equipment) => [part.name, partSubtitle(part)].filter(Boolean).join(" · ");

export function slotOptions({ parts, stock }: ServiceContext): Array<[string, string]> {
  const mounted = new Set(parts.map((part) => part.partType));
  const empty = [...new Set(stock.map((part) => part.partType ?? "custom"))].filter(
    (type) => type === "custom" || !mounted.has(type),
  );
  return [
    ["", "Bitte wählen"],
    ...parts.map((part): [string, string] => [part.id, withSubtitle(part)]),
    ...empty.map((type): [string, string] => [EMPTY_SLOT + type, `${PART_LABELS[type] ?? type} (gerade keins verbaut)`]),
  ];
}

export const slotPartType = (slot: string, parts: Equipment[]): string | null =>
  slot.startsWith(EMPTY_SLOT) ? slot.slice(EMPTY_SLOT.length) : (byId(parts, slot)?.partType ?? null);

export function stockOptions(slot: string, { parts, stock }: ServiceContext): Array<[string, string]> {
  const type = slotPartType(slot, parts);
  return stock.filter((part) => type && (part.partType ?? "custom") === type).map((part) => [part.id, withSubtitle(part)]);
}

export function swapNextOptions(slot: string, context: ServiceContext): Array<[SwapNext, string]> {
  const fromStock: Array<[SwapNext, string]> = stockOptions(slot, context).length > 0 ? [["stock", "Aus dem Lager"]] : [];
  if (slot.startsWith(EMPTY_SLOT)) return fromStock;
  return [["same", "Gleiches Modell, neu"], ["other", "Anderes Modell"], ...fromStock, ["none", "Nichts, nur ausgebaut"]];
}

/** Ausgefüllte Tausche. Ein leer gelassener stört nicht. */
const chosenSwaps = (form: ServiceForm) => (form.kind === "care" ? [] : form.swaps.filter((swap) => swap.slot !== ""));

function swapInstall(swap: SwapForm, old: Equipment | undefined, form: ServiceForm, context: ServiceContext): SwapDraft["installed"] {
  if (swap.next === "none") return null;
  if (swap.next === "stock" || !old) return { existingId: swap.stockId };
  const source = swap.next === "same" ? old : swap;
  const tyre = tyreFields(old.partType, swap.next === "same" ? tyreChoiceOf(old) : swap);
  return {
    part: {
      parentId: context.device.id,
      partType: old.partType ?? "custom",
      name: old.name,
      brand: source.brand?.trim() || null,
      model: source.model?.trim() || null,
      variant: source.variant?.trim() || null,
      catalogId: source.catalogId,
      ...tyre,
      installedAt: form.date,
      startKm: 0,
    },
    // Der Plan des alten Teils, samt eigener Abstände. Verschoben ist nichts mehr.
    intervals: context.intervals
      .filter((interval) => interval.equipmentId === old.id)
      .map(({ task, taskLabel: label, basis, value, source: from }) => ({ task, taskLabel: label, basis, value, source: from })),
  };
}

function swapMoves(swap: SwapDraft, form: ServiceForm, { device, parts, stock }: ServiceContext): PartMove[] {
  const { oldId, removedTo, installed } = swap;
  const old = byId(parts, oldId);
  const existing = installed && "existingId" in installed ? byId(stock, installed.existingId) : undefined;
  const stateOf = ({ parentId, retiredAt }: Equipment) => ({ parentId, retiredAt });
  return [
    ...(old
      ? [{ partId: old.id, from: stateOf(old), to: { parentId: null, retiredAt: removedTo === "archive" ? form.date : null } }]
      : []),
    ...(existing ? [{ partId: existing.id, from: stateOf(existing), to: { parentId: device.id, retiredAt: null } }] : []),
  ];
}

/* ── Prüfen und Speichern ──────────────────────────────────── */

/** Seit wann ist das Teil, wo es ist? Erster Einbau oder letzter Wechsel. */
function placedSince(part: Equipment, entries: ServiceEntry[]): string {
  return entries
    .filter((entry) => !entry.voidedAt && entry.items.some((i) => isReplace(i) && (i.installedId === part.id || (i.equipmentId === part.id && i.removedTo))))
    .reduce((latest, { servicedOn }) => (servicedOn > latest ? servicedOn : latest), part.installedAt ?? "");
}

function headErrors(form: EntryForm, kind: ServiceEntryKind, touched: Equipment[], { entries, todayISO }: ServiceContext): string[] {
  const tooEarly = form.date ? touched.find((part) => form.date < placedSince(part, entries)) : undefined;
  return [
    (!form.date || form.date > todayISO) && "Bitte gib an, wann es war. Nicht in der Zukunft.",
    !!tooEarly && `${tooEarly.name}: Das Datum liegt vor dem Einbau (${fmtDateFull(placedSince(tooEarly, entries))}).`,
    !!form.odometer?.trim() && parseNumber(form.odometer) === null && "Der km-Stand ist keine Zahl.",
    form.cost.trim() !== "" && parseNumber(form.cost) === null && "Die Kosten sind keine Zahl.",
    kind === "workshop" && !form.workshopName.trim() && "Bitte schreib dazu, welche Werkstatt es war.",
  ].filter(isText);
}

function swapErrors(swaps: SwapForm[], { parts }: ServiceContext): string[] {
  const hasTwice = (ids: string[]) => new Set(ids).size < ids.length;
  const nameOf = ({ slot }: SwapForm) => byId(parts, slot)?.name ?? PART_LABELS[slotPartType(slot, parts) ?? ""] ?? "Teil";
  const stockIds = swaps.filter((swap) => swap.next === "stock" && swap.stockId).map((swap) => swap.stockId);
  return [
    (hasTwice(swaps.map((swap) => swap.slot).filter((slot) => slot !== `${EMPTY_SLOT}custom`)) || hasTwice(stockIds)) &&
      "Ein Teil steht doppelt da. Bitte nimm einen Tausch wieder raus.",
    ...swaps.map(
      (swap) => swap.next === "stock" && !swap.stockId && `${nameOf(swap)}: Wähl aus, welches Teil aus dem Lager kommt.`,
    ),
    ...swaps.map(
      (swap) =>
        swap.next === "other" &&
        !(swap.brand.trim() && swap.model.trim()) &&
        `${nameOf(swap)}: Wähl das neue Teil aus der Liste oder trag Marke und Modell selbst ein.`,
    ),
    ...swaps.map((swap) => swap.next === "other" && tyreError(slotPartType(swap.slot, parts), swap.tireWidth)),
  ].filter(isText);
}

export function serviceErrors(form: ServiceForm, context: ServiceContext): string[] {
  const swaps = chosenSwaps(form);
  const cared = careItems(form, context);
  const needsNote = [...form.bikeTasks, ...Object.values(form.care).flat()].includes("custom") && hasCare(form);
  const touchedIds = new Set([...cared.map((i) => i.equipmentId), ...swaps.flatMap((s) => [s.slot, s.next === "stock" ? s.stockId : ""])]);
  const touched = [...context.parts, ...context.stock].filter((part) => touchedIds.has(part.id));
  return [
    form.kind === "swap" && swaps.length === 0 && "Wähl aus, welches Teil du getauscht hast.",
    form.kind !== "swap" && swaps.length + cared.length === 0 && "Wähl mindestens eine Arbeit aus.",
    needsNote && !form.note.trim() && "Bitte schreib in die Notiz, was du gemacht hast.",
    ...headErrors(form, form.kind, touched, context),
    ...swapErrors(swaps, context),
  ].filter(isText);
}

/** `computedKm` = berechneter Stand an diesem Tag. Gespeichert wird nur eine
 *  Abweichung; sie steht im Servicebuch und ändert die Zählung nicht. */
export function buildEntryPatch(form: EntryForm, computedKm: number | null): ServiceEntryPatch {
  const cost = parseNumber(form.cost);
  const odometer = form.odometer === null ? null : parseNumber(form.odometer);
  return {
    servicedOn: form.date,
    odometerKm: odometer === computedKm ? null : odometer,
    workshopName: form.workshopName.trim() || null,
    costCents: cost === null ? null : Math.round(cost * 100),
    note: form.note.trim() || null,
  };
}

export function buildService(form: ServiceForm, context: ServiceContext, computedKm: number | null): ServiceDraft {
  const swaps = chosenSwaps(form).map((swap): SwapDraft => {
    const old = byId(context.parts, swap.slot);
    return { oldId: old?.id ?? null, removedTo: old ? swap.removedTo : null, installed: swapInstall(swap, old, form, context) };
  });
  const patch = buildEntryPatch(form, computedKm);
  return {
    entry: {
      ...patch,
      bikeId: context.device.id,
      entryKind: form.kind,
      workshopName: form.kind === "workshop" ? patch.workshopName : null,
    },
    items: careItems(form, context),
    swaps,
    moves: swaps.flatMap((swap) => swapMoves(swap, form, context)),
  };
}

/* ── Servicebuch ansehen, ändern, stornieren ───────────────── */

export function servicesOf(deviceId: string, entries: ServiceEntry[], withVoided: boolean): ServiceEntry[] {
  return entries
    .filter((entry) => entry.bikeId === deviceId && (withVoided || !entry.voidedAt))
    .sort((a, b) => b.servicedOn.localeCompare(a.servicedOn) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

function swapLine(item: ServiceEntry["items"][number], equipment: Equipment[]): string {
  const old = byId(equipment, item.equipmentId);
  const fresh = byId(equipment, item.installedId);
  const verb = !item.removedTo ? "eingebaut" : item.installedId ? "getauscht" : "ausgebaut";
  const freshText = fresh && partSubtitle(fresh);
  return [
    `${(old ?? fresh)?.name ?? "Entferntes Teil"} ${verb}.`,
    freshText && `Neu: ${freshText}.`,
    item.removedTo && `Alt: ${item.removedTo === "stock" ? "Lager" : "Archiv"}.`,
  ]
    .filter(Boolean)
    .join(" ");
}

export const wholeLabel = (device: Equipment | undefined): string => (device?.kind === "trainer" ? "Ganze Rolle" : "Ganzes Rad");

/** Je Teil eine Zeile mit seinen Arbeiten, je Tausch eine eigene. */
export function entryLines(entry: ServiceEntry, equipment: Equipment[], intervals: EquipmentInterval[]): string[] {
  const nameOf = (id: string | null) => (id && id === entry.bikeId ? wholeLabel(byId(equipment, id)) : (byId(equipment, id)?.name ?? "Entferntes Teil"));
  const care = new Map<string, Set<string>>();
  for (const item of entry.items.filter((i) => !isReplace(i))) {
    const interval = byId(intervals, item.resetsIntervalId);
    const label = taskLabel({ task: item.task, taskLabel: interval?.task === "custom" ? interval.taskLabel : null });
    const name = nameOf(item.equipmentId);
    care.set(name, new Set([...(care.get(name) ?? []), label]));
  }
  return [
    ...[...care].map(([name, labels]) => `${name}: ${[...labels].join(", ")}`),
    ...entry.items.filter(isReplace).map((item) => swapLine(item, equipment)),
  ];
}

const EURO = new Intl.NumberFormat("de-DE", { style: "currency", currency: "EUR" });

export function entryMeta(entry: ServiceEntry, computedKm: number | null): string {
  const km = entry.odometerKm ?? computedKm;
  return [
    entry.workshopName ? `${KIND_LABELS[entry.entryKind]}: ${entry.workshopName}` : KIND_LABELS[entry.entryKind],
    km !== null && formatKm(km),
    entry.costCents !== null && EURO.format(entry.costCents / 100),
    entry.origin === "self" ? "selbst dokumentiert" : "von Werkstatt bestätigt",
  ]
    .filter(Boolean)
    .join(" · ");
}

export const hasSwap = (entry: ServiceEntry): boolean => entry.items.some((item) => item.removedTo || item.installedId);

export const entryFormFrom = (entry: ServiceEntry): EntryForm => ({
  date: entry.servicedOn,
  odometer: entry.odometerKm === null ? null : formatNumber(entry.odometerKm),
  workshopName: entry.workshopName ?? "",
  cost: entry.costCents === null ? "" : (entry.costCents / 100).toFixed(2).replace(".", ","),
  note: entry.note ?? "",
});

export function entryPatchErrors(form: EntryForm, entry: ServiceEntry, context: ServiceContext): string[] {
  // Beim Tausch steht das Datum fest, dort gibt es nichts zu prüfen.
  const touched = hasSwap(entry) ? [] : context.parts.filter((part) => entry.items.some((i) => i.equipmentId === part.id));
  return headErrors(form, entry.entryKind, touched, context);
}

/** Was beim Stornieren zurückwandert — oder warum es nicht geht. */
export function cancelPlan(entry: ServiceEntry, entries: ServiceEntry[], equipment: Equipment[]): { moves: PartMove[] } | { blocked: string } {
  const swaps = entry.items.filter((item) => item.removedTo || item.installedId);
  const ids = new Set(swaps.flatMap((item) => [item.equipmentId, item.installedId]).filter((id) => id !== null));
  const others = entries.filter((other) => other.id !== entry.id);
  const touches = (other: ServiceEntry, partIds: Set<string>) =>
    hasSwap(other) && other.items.some((i) => isReplace(i) && [i.equipmentId, i.installedId].some((id) => id !== null && partIds.has(id)));
  const isLater = (other: ServiceEntry) => Date.parse(other.createdAt) > Date.parse(entry.createdAt);
  if (others.some((other) => !other.voidedAt && isLater(other) && touches(other, ids))) {
    return { blocked: "Diese Teile wurden danach noch mal getauscht. Storniere erst den späteren Tausch." };
  }

  const moves: PartMove[] = [];
  for (const { equipmentId, installedId, removedTo } of swaps) {
    const old = byId(equipment, equipmentId);
    const fresh = byId(equipment, installedId);
    if (removedTo && !old) {
      return { blocked: "Das alte Teil gibt es nicht mehr. Darum lässt sich dieser Tausch nicht mehr stornieren." };
    }
    const isSlotTaken = equipment.some(
      (part) =>
        old && old.partType !== "custom" && part.partType === old.partType && part.parentId === entry.bikeId && !part.retiredAt && part.id !== installedId,
    );
    if (isSlotTaken || (old && old.parentId !== null) || (fresh && (fresh.parentId !== entry.bikeId || fresh.retiredAt))) {
      return { blocked: "Am Rad ist inzwischen etwas anderes verbaut. Darum lässt sich dieser Tausch nicht mehr stornieren." };
    }
    if (old) {
      moves.push({ partId: old.id, from: { parentId: old.parentId, retiredAt: old.retiredAt }, to: { parentId: entry.bikeId, retiredAt: null } });
    }
    if (fresh) {
      // Neu angelegt hat es dieser Eintrag nur, wenn es vorher nirgends vorkam.
      const isCreatedHere = fresh.installedAt === entry.servicedOn && !others.some((other) => !isLater(other) && touches(other, new Set([fresh.id])));
      moves.push({
        partId: fresh.id,
        from: { parentId: fresh.parentId, retiredAt: fresh.retiredAt },
        to: { parentId: null, retiredAt: isCreatedHere ? entry.servicedOn : null },
      });
    }
  }
  return { moves };
}

/* ── Fällig-Liste ──────────────────────────────────────────── */

export interface DueRow {
  view: EquipmentItemView;
  row: EquipmentItemView["intervals"][number];
  /** null bei Schuhen. */
  deviceId: string | null;
  deviceName: string | null;
}

/** Alle Erinnerungen über alle Räder, Dringendes zuerst. */
export function dueGroups(devices: DeviceView[], shoes: EquipmentItemView[]): Record<"due" | "soon" | "later", DueRow[]> {
  const rowsOf = (view: EquipmentItemView, device: Equipment | null): DueRow[] =>
    view.intervals.map((row) => ({ view, row, deviceId: device?.id ?? null, deviceName: device?.name ?? null }));
  const rows = [
    ...devices.flatMap((device) => device.parts.flatMap((part) => rowsOf(part, device.item))),
    ...shoes.flatMap((shoe) => rowsOf(shoe, null)),
  ].sort((a, b) => b.row.result.share - a.row.result.share);
  const only = (status: string) => rows.filter(({ row }) => row.result.status === status);
  return { due: only("due"), soon: only("soon"), later: only("ok") };
}

/** „Erledigt": heute, diese Arbeit, sonst nichts. */
export function doneDraft({ view, row, deviceId }: DueRow, intervals: EquipmentInterval[], todayISO: string): ServiceDraft {
  const { id, task } = row.interval;
  const resets = task === "custom" ? [id] : intervalsResetBy(task, view.item, intervals);
  return {
    entry: { bikeId: deviceId, servicedOn: todayISO, entryKind: "care" },
    items: resets.map((resetsIntervalId) => ({ equipmentId: view.item.id, task, resetsIntervalId })),
    swaps: [],
    moves: [],
  };
}
