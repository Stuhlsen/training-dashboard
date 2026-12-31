/* ============================================================
   FEATURES/EQUIPMENT/EQUIPMENT-VIEW-MODEL.TS — Texte und Masken-Logik
   des Ausrüstungs-Tabs (Fahrplan 35 E4). Kein DOM, kein I/O.
   ============================================================ */

import type { EquipmentSetup, PartDraft } from "../../api/hooks/useEquipmentCare";
import type { BikeType, Equipment, PartPlacement } from "../../api/supabase/equipment";
import type { EquipmentInterval, IntervalBasis } from "../../api/supabase/equipment-intervals";
import type { CatalogPart } from "../../api/supabase/part-catalog";
import { defaultIntervalsFor, defaultPartsForSetup, PART_TYPES } from "../../core/equipment-defaults.js";
import { startKmFromOdometer } from "../../core/equipment-overview.js";
import { fmtDateFull } from "../../core/format.js";
import { PART_LABELS, TASK_LABELS } from "./equipment-tasks";
import { EMPTY_TYRE, tyreChoiceOf, tyreError, tyreFields, type TyreChoice } from "./tyre";

type Status = "due" | "soon" | "ok" | "unknown";

/** Farbe steht nie allein, immer neben dem Text. */
export const STATUS_VIEW: Record<Status, { label: string; color: string }> = {
  due: { label: "fällig", color: "var(--danger)" },
  soon: { label: "bald", color: "var(--warn)" },
  ok: { label: "ok", color: "var(--ok)" },
  unknown: { label: "—", color: "var(--ink-3)" },
};

const NUMBER = new Intl.NumberFormat("de-DE", { maximumFractionDigits: 0 });

export const formatNumber = (value: number): string => NUMBER.format(value);

/** km-Zahl mit Einheit; „—", solange die Fahrten fehlen. */
export const formatKm = (km: number | null): string => (km === null ? "—" : `${NUMBER.format(km)} km`);

/** Zahl aus einem Eingabefeld; null bei leer, Unsinn oder negativ. „3.500" ist
 *  deutsch geschrieben und heißt 3500, so zeigt die Seite km auch an. */
export function parseNumber(text: string): number | null {
  const isGrouped = /^\d{1,3}(\.\d{3})+(,\d*)?$/.test(text.trim());
  const value = Number((isGrouped ? text.replaceAll(".", "") : text).trim().replace(",", "."));
  return text.trim() === "" || !Number.isFinite(value) || value < 0 ? null : value;
}

export function remainingText(result: {
  status: Status;
  share: number;
  remaining: { km?: number; days?: number };
}): string {
  const { km, days } = result.remaining;
  if (result.status === "unknown") return "—";
  const isDue = result.status === "due";
  if (days !== undefined) {
    const count = Math.abs(days);
    if (isDue && count === 0) return "heute fällig";
    return isDue ? `seit ${count} ${count === 1 ? "Tag" : "Tagen"} fällig` : `noch ${count} ${count === 1 ? "Tag" : "Tage"}`;
  }
  const rounded = Math.round(Math.abs(km ?? 0));
  if (!isDue) return `noch ${NUMBER.format(Math.max(1, rounded))} km`;
  return rounded === 0 ? "jetzt fällig" : `seit ${NUMBER.format(rounded)} km fällig`;
}

interface IntervalText {
  task: string;
  taskLabel?: string | null;
  basis: IntervalBasis;
  value: number;
}

export const taskLabel = ({ task, taskLabel: own }: Pick<IntervalText, "task" | "taskLabel">): string =>
  own || TASK_LABELS[task] || task;

const UNITS: Record<IntervalBasis, string> = { km: "km", days: "Tage", hours: "Stunden" };

export function intervalTitle(interval: IntervalText): string {
  if (interval.basis === "days" && interval.value === 1) return `${taskLabel(interval)} jeden Tag`;
  return `${taskLabel(interval)} alle ${NUMBER.format(interval.value)} ${UNITS[interval.basis]}`;
}

export function bannerText(due: number, soon: number): string | null {
  const parts = (n: number) => `${n} ${n === 1 ? "Teil" : "Teile"}`;
  if (due > 0) return `${parts(due)} fällig${soon > 0 ? `, ${soon} bald` : ""}`;
  return soon > 0 ? `${parts(soon)} bald fällig` : null;
}

export function partSubtitle(part: Partial<Pick<Equipment, "brand" | "model" | "variant">>): string | null {
  const name = [part.brand, part.model].filter(Boolean).join(" ");
  return [name, part.variant].filter(Boolean).join(" · ") || null;
}

/** Selbst eingetragen und noch nicht in der gemeinsamen Liste (V1b). */
export const isPlaceholder = (part: Equipment): boolean =>
  !!part.brand && !!part.model && !part.catalogId && part.partType !== "custom";

/* ── Rad-Assistent ─────────────────────────────────────────── */

export interface PartPick {
  selected?: boolean;
  /** Fehlt/null = seit dem Kauf verbaut; "" = getauscht, Datum fehlt noch. */
  installedOn?: string | null;
}

export interface WizardState {
  name: string;
  bikeType: BikeType;
  crank: string;
  notes: string;
  purchasedOn: string;
  odometer: string;
  chainCare: Equipment["chainCare"];
  tireSetup: Equipment["tireSetup"];
  shifting: Equipment["shifting"];
  /** Nur Abweichungen vom Vorschlag, je Teile-Art. */
  picks: Record<string, PartPick>;
}

export const emptyWizard = (): WizardState => ({
  name: "",
  bikeType: "road",
  crank: "",
  notes: "",
  purchasedOn: "",
  odometer: "",
  chainCare: null,
  tireSetup: null,
  shifting: null,
  picks: {},
});

export const wizardFromBike = (bike: Equipment): WizardState => ({
  ...emptyWizard(),
  name: bike.name,
  bikeType: bike.bikeType ?? "road",
  crank: bike.crankLengthMm === null ? "" : String(bike.crankLengthMm),
  notes: bike.notes ?? "",
  purchasedOn: bike.installedAt ?? "",
  chainCare: bike.chainCare,
  tireSetup: bike.tireSetup,
  shifting: bike.shifting,
});

export const setupOf = ({
  kind,
  chainCare,
  tireSetup,
  shifting,
}: Pick<Equipment, "kind" | "chainCare" | "tireSetup" | "shifting">) => ({ kind, chainCare, tireSetup, shifting });

const wizardSetup = (state: WizardState) => setupOf({ ...state, kind: "bike" });

/** Alle Teile, die es bei diesem Setup gibt, mit Vorschlag oder eigener Wahl.
 *  `extra` = nicht vorausgewählt, steht eingeklappt. */
export function partChoices(state: WizardState) {
  return defaultPartsForSetup(wizardSetup(state)).map(({ partType, preselected }) => {
    const pick = state.picks[partType];
    return {
      partType,
      extra: !preselected,
      selected: pick?.selected ?? preselected,
      installedOn: pick?.installedOn ?? null,
    };
  });
}

const chosenParts = (state: WizardState) => partChoices(state).filter((choice) => choice.selected);

export const planPreview = (state: WizardState) =>
  chosenParts(state).map(({ partType }) => ({
    partType,
    lines: defaultIntervalsFor(partType, wizardSetup(state)).map(intervalTitle),
  }));

/** Was im jeweiligen Schritt noch fehlt; leer = weiter geht's.
 *  `recordedKm` null = Fahrten nicht geladen. */
export function wizardErrors(state: WizardState, step: number, todayISO: string, recordedKm: number | null): string[] {
  if (step === 0) {
    const crank = parseNumber(state.crank);
    return [
      !state.name.trim() && "Bitte gib dem Rad einen Namen.",
      (!state.purchasedOn || state.purchasedOn > todayISO) &&
        "Bitte gib an, wann du das Rad gekauft hast. Ungefähr reicht, aber nicht in der Zukunft.",
      state.odometer.trim() !== "" && parseNumber(state.odometer) === null && "Der km-Stand ist keine Zahl.",
      parseNumber(state.odometer) !== null &&
        recordedKm === null &&
        "Deine Fahrten sind gerade nicht geladen, der km-Stand lässt sich nicht verrechnen. Lass das Feld leer oder versuch es später.",
      state.crank.trim() !== "" && (crank === null || crank < 100 || crank > 250) && "Kurbellänge bitte in mm, 100 bis 250.",
    ].filter((text) => text !== false);
  }
  if (step === 1) {
    return state.chainCare && state.tireSetup && state.shifting ? [] : ["Bitte beantworte alle drei Fragen."];
  }
  return chosenParts(state)
    .filter(({ installedOn }) => installedOn !== null && (installedOn < state.purchasedOn || installedOn > todayISO))
    .map(({ partType }) => `${PART_LABELS[partType]}: Das Datum muss zwischen Kauf und heute liegen.`);
}

interface BikeContext {
  /** Bestehendes Rad, das eingerichtet wird; null = neu. */
  bike: Equipment | null;
  /** Wird es das Standardrad? Ein bestehendes verliert die Kennzeichnung nie. */
  isDefault: boolean;
  recordedKm: number | null;
  /** false = nur die Angaben zum Rad ändern. */
  withParts?: boolean;
  equipment?: Equipment[];
}

/** Teile, die mit dem Gerät gekommen sind, behalten dessen Datum und Start-km. */
function followOf(device: Equipment | null, equipment: Equipment[], to: PartPlacement): Pick<EquipmentSetup, "follow"> {
  if (!device || (device.installedAt === to.installedAt && device.startKm === to.startKm)) return {};
  const from = { installedAt: device.installedAt, startKm: device.startKm };
  const partIds = equipment
    .filter((p) => p.parentId === device.id && p.installedAt === from.installedAt && p.startKm === from.startKm)
    .map((p) => p.id);
  return partIds.length > 0 ? { follow: { partIds, from, to } } : {};
}

export function buildBikeSetup(state: WizardState, context: BikeContext): EquipmentSetup {
  const { bike, isDefault, recordedKm, withParts = true, equipment = [] } = context;
  const crank = parseNumber(state.crank);
  const odometer = parseNumber(state.odometer);
  const startKm = odometer === null && bike ? bike.startKm : startKmFromOdometer(odometer, recordedKm ?? 0);
  const setup = wizardSetup(state);
  return {
    deviceId: bike?.id ?? null,
    device: {
      kind: "bike",
      name: state.name.trim(),
      bikeType: state.bikeType,
      crankLengthMm: crank === null ? null : Math.round(crank),
      notes: state.notes.trim() || null,
      chainCare: state.chainCare,
      tireSetup: state.tireSetup,
      shifting: state.shifting,
      installedAt: state.purchasedOn,
      startKm,
      ...(bike && !isDefault ? {} : { isDefault }),
    },
    ...followOf(bike, equipment, { installedAt: state.purchasedOn, startKm }),
    parts: (withParts ? chosenParts(state) : []).map(({ partType, installedOn }) =>
      partDraft(partType, setup, { installedAt: installedOn || state.purchasedOn, startKm: installedOn ? 0 : startKm }),
    ),
  };
}

/** Neues Teil mit den Richtwerten seiner Art. */
export function partDraft(
  partType: string,
  setup: ReturnType<typeof setupOf>,
  fields: Pick<PartDraft, "installedAt" | "startKm"> & Partial<PartDraft>,
): PartDraft {
  return {
    partType,
    name: PART_LABELS[partType] ?? partType,
    intervals: defaultIntervalsFor(partType, setup),
    ...fields,
  };
}

/** Einbaudatum und Start-km. Beim Ändern bleiben die Start-km, solange das
 *  Datum bleibt; ein neues Datum heißt: neues Teil, zählt ab null. */
export function partPlacement(
  device: Pick<Equipment, "installedAt" | "startKm">,
  sincePurchase: boolean,
  installedOn: string,
  part: Pick<Equipment, "installedAt" | "startKm"> | null,
): Pick<PartDraft, "installedAt" | "startKm"> {
  const installedAt = (sincePurchase ? device.installedAt : installedOn) || null;
  if (part && part.installedAt === installedAt) return { installedAt, startKm: part.startKm };
  return { installedAt, startKm: sincePurchase ? device.startKm : 0 };
}

/** Welches Produkt ist es? Aus der gemeinsamen Liste oder selbst eingetragen. */
export interface PartChoice extends TyreChoice {
  partType: string;
  brand: string;
  model: string;
  variant: string;
  catalogId: string | null;
  /** Text der Suche, solange nichts gewählt ist. */
  query: string;
}

export interface PartFormState extends PartChoice {
  /** Nur für eigene Teile, sonst steht der Name fest. */
  name: string;
  sincePurchase: boolean;
  installedOn: string;
}

export function partFormFrom(part: Equipment | null, device: Equipment, firstType: string): PartFormState {
  if (!part) {
    const sincePurchase = !!device.installedAt;
    return { partType: firstType, name: "", brand: "", model: "", variant: "", catalogId: null, query: "", ...EMPTY_TYRE, sincePurchase, installedOn: "" };
  }
  return {
    partType: part.partType ?? "custom",
    name: part.name,
    brand: part.brand ?? "",
    model: part.model ?? "",
    variant: part.variant ?? "",
    catalogId: part.catalogId,
    query: "",
    ...tyreChoiceOf(part),
    sincePurchase: !!device.installedAt && part.installedAt === device.installedAt,
    installedOn: part.installedAt ?? "",
  };
}

export function partErrors(form: PartFormState, part: Equipment | null, todayISO: string): string[] {
  // Ein altes Teil ohne Datum darf ohne bleiben, ein neues nicht.
  const isDateMissing = !form.installedOn && (!part || part.installedAt !== null);
  return [
    form.partType === "custom" && !form.name.trim() && "Bitte gib dem Teil einen Namen.",
    form.query.trim() !== "" &&
      !form.brand.trim() &&
      "Wähl einen Treffer aus der Liste oder tipp auf „Selbst eintragen“. Ohne Marke geht es auch: dann leer die Suche.",
    !!form.brand.trim() !== !!form.model.trim() && "Bitte gib Marke und Modell an, oder lass beides leer.",
    tyreError(form.partType, form.tireWidth),
    !form.sincePurchase &&
      (isDateMissing || form.installedOn > todayISO) &&
      "Bitte gib an, wann das Teil eingebaut wurde. Nicht in der Zukunft.",
  ].filter((text) => text !== false);
}

export function buildPartFields(form: PartFormState, device: Equipment, part: Equipment | null) {
  return {
    name: form.partType === "custom" ? form.name.trim() : (part?.name ?? PART_LABELS[form.partType] ?? form.partType),
    brand: form.brand.trim() || null,
    model: form.model.trim() || null,
    variant: form.variant.trim() || null,
    catalogId: form.catalogId,
    ...tyreFields(form.partType, form),
    ...partPlacement(device, form.sincePurchase, form.installedOn, part),
  };
}

/** Teile-Arten, die an diesem Gerät noch fehlen; Eigenes geht immer. */
export function addablePartTypes(device: Equipment, mounted: string[]): string[] {
  // Beim Smart-Bike gibt es keinen Vorschlag, aber die freie Wahl.
  const fitting =
    device.kind === "smart_bike"
      ? PART_TYPES.filter((type) => type !== "cog")
      : defaultPartsForSetup(setupOf(device)).map(({ partType }) => partType);
  return [...fitting.filter((type) => type !== "custom" && !mounted.includes(type)), "custom"];
}

/* ── Rolle und Smart-Bike ──────────────────────────────────── */

/* Umstellen verschiebt alte km (core/ kennt nur den heutigen Stand). Nichts
   geht verloren, aber es soll niemanden überraschen. */
export const MOUNT_QUESTION =
  "Alle bisherigen Fahrten auf dieser Rolle zählen dann zum neuen Rad, nicht mehr zum alten. Stellst du es zurück, ist alles wie vorher. Umstellen?";
export const defaultQuestion = (name: string, isBike: boolean, hasAssigned: boolean): string =>
  `Alle bisherigen Fahrten${isBike ? "" : " drinnen"} zählen dann zu „${name}“.${hasAssigned ? " Was du im Fahrtenbuch von Hand zugeordnet hast, bleibt." : ""} Stellst du es zurück, ist alles wie vorher. Umstellen?`;

export interface IndoorForm {
  kind: "trainer" | "smart_bike";
  name: string;
  trainerType: Equipment["trainerType"];
  mountedBikeId: string;
  since: string;
}

export function indoorFormFrom(device: Equipment | null, bikes: Equipment[]): IndoorForm {
  if (!device) {
    // Nur ein Rad da? Dann steht wohl das auf der Rolle.
    return { kind: "trainer", name: "", trainerType: null, mountedBikeId: bikes.length === 1 ? bikes[0].id : "", since: "" };
  }
  return {
    kind: device.kind === "smart_bike" ? "smart_bike" : "trainer",
    name: device.name,
    trainerType: device.trainerType,
    mountedBikeId: device.mountedBikeId ?? "",
    since: device.installedAt ?? "",
  };
}

export function indoorErrors(form: IndoorForm, todayISO: string): string[] {
  return [
    !form.name.trim() && "Bitte gib dem Gerät einen Namen.",
    form.kind === "trainer" && !form.trainerType && "Bitte wähl, wie das Rad befestigt ist.",
    (!form.since || form.since > todayISO) && "Bitte gib an, seit wann du es nutzt. Nicht in der Zukunft.",
  ].filter((text) => text !== false);
}

export function buildIndoorSetup(
  form: IndoorForm,
  device: Equipment | null,
  isDefault: boolean,
  equipment: Equipment[] = [],
): EquipmentSetup {
  const isTrainer = form.kind === "trainer";
  // Nur der Direktantrieb hat eine eigene Kassette.
  const partTypes = !device && isTrainer && form.trainerType === "direct_drive" ? ["cog"] : [];
  const setup = setupOf({ kind: form.kind, chainCare: null, tireSetup: null, shifting: null });
  return {
    deviceId: device?.id ?? null,
    device: {
      kind: form.kind,
      name: form.name.trim(),
      trainerType: isTrainer ? form.trainerType : null,
      mountedBikeId: isTrainer ? form.mountedBikeId || null : null,
      installedAt: form.since,
      ...(device && !isDefault ? {} : { isDefault }),
    },
    ...followOf(device, equipment, { installedAt: form.since, startKm: device?.startKm ?? 0 }),
    parts: partTypes.map((partType) => partDraft(partType, setup, { installedAt: form.since, startKm: 0 })),
  };
}

/* ── Intervalle ────────────────────────────────────────────── */

export interface IntervalDraft {
  task: string;
  taskLabel: string;
  basis: IntervalBasis;
  value: string;
}

export function intervalErrors(draft: IntervalDraft): string[] {
  return [
    !((parseNumber(draft.value) ?? 0) >= 1) && "Der Abstand muss eine Zahl ab 1 sein.",
    draft.task === "custom" && !draft.taskLabel.trim() && "Bitte schreib dazu, was zu tun ist.",
  ].filter((text) => text !== false);
}

/** Felder zum Speichern. Ein geändertes Maß hebt die Verschiebung auf, sie
 *  bezog sich auf das alte. */
export function intervalFieldsFrom(draft: IntervalDraft, old: EquipmentInterval | null) {
  const value = Math.round(parseNumber(draft.value) ?? 0);
  const isMoved = !!old && (old.basis !== draft.basis || old.value !== value);
  return {
    task: draft.task,
    taskLabel: draft.task === "custom" ? draft.taskLabel.trim() : null,
    basis: draft.basis,
    value,
    source: "custom" as const,
    ...(isMoved ? { postponedAt: null, postponedUntil: null, postponedExtraKm: null } : {}),
  };
}

export function postponedText(interval: {
  basis: IntervalBasis;
  value: number;
  postponedUntil: string | null;
  postponedExtraKm: number | null;
}): string {
  if (interval.basis === "km") return `verschoben auf ${formatKm(interval.value + (interval.postponedExtraKm ?? 0))}`;
  return `verschoben bis ${fmtDateFull(interval.postponedUntil)}`;
}

interface HistoryView {
  item: { startKm: number };
  intervals: Array<{ interval: { basis: string }; usage: { missingHistoryBefore: string | null } }>;
}

/** Q10: Das Teil ist älter als die erste bekannte Fahrt, und niemand hat die
 *  km davor eingetragen. */
export function historyHint(parts: HistoryView[]): string | null {
  const before = parts
    .filter(({ item }) => item.startKm === 0)
    .flatMap(({ intervals }) => intervals)
    .find(({ interval, usage }) => interval.basis === "km" && usage.missingHistoryBefore)?.usage.missingHistoryBefore;
  return before
    ? `Fahrten vor dem ${fmtDateFull(before)} kennt das Dashboard nicht. Manche Teile haben also mehr km, als hier steht.`
    : null;
}

/* ── Teile-Liste ───────────────────────────────────────────── */

export function searchCatalog(entries: CatalogPart[], query: string): CatalogPart[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((entry) => {
    const text = `${entry.brand} ${entry.model} ${entry.variant}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}

/** Gleiche Platzhalter mehrerer Athleten werden EIN Eintrag in der Liste. */
export function groupPlaceholders(parts: Equipment[]): Equipment[][] {
  const clean = (text: string | null) => (text ?? "").trim().toLowerCase();
  const groups = new Map<string, Equipment[]>();
  for (const p of parts) {
    const key = JSON.stringify([p.partType, clean(p.brand), clean(p.model), clean(p.variant)]);
    groups.set(key, [...(groups.get(key) ?? []), p]);
  }
  return [...groups.values()];
}
