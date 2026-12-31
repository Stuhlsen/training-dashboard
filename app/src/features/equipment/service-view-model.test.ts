/* Tests: features/equipment/service-view-model.ts — Servicebuch: Maske, Tausch, Storno, Fällig-Liste (Fahrplan 35 E5). */

import { describe, expect, it } from "vitest";
import type { Equipment } from "../../api/supabase/equipment";
import type { EquipmentInterval } from "../../api/supabase/equipment-intervals";
import type { ServiceEntry } from "../../api/supabase/equipment-service-log";
import { evaluateEquipment } from "../../core/equipment-overview.js";
import {
  buildEntryPatch,
  buildService,
  cancelPlan,
  careChoices,
  doneDraft,
  dueGroups,
  entryFormFrom,
  entryLines,
  entryMeta,
  entryPatchErrors,
  newSwap,
  resetChoices,
  serviceErrors,
  serviceForm,
  servicesOf,
  slotOptions,
  swapNextOptions,
  type ServiceForm,
} from "./service-view-model";

const TODAY = "2026-12-29";
const item = (over: Partial<Equipment>) =>
  ({ brand: null, model: null, variant: null, catalogId: null, parentId: null, startKm: 0, isDefault: false, retiredAt: null, installedAt: "2026-01-01", ...over }) as Equipment;
const interval = (id: string, equipmentId: string, task: string, over: Partial<EquipmentInterval> = {}) =>
  ({ id, equipmentId, task, taskLabel: null, basis: "km", value: 200, source: "default", postponedAt: null, postponedUntil: null, postponedExtraKm: null, ...over }) as EquipmentInterval;
const entry = (over: Partial<ServiceEntry>): ServiceEntry => ({
  id: "e1", profileId: "p", bikeId: "b", servicedOn: "2026-06-01", odometerKm: null, entryKind: "care", workshopName: null,
  costCents: null, note: null, origin: "self", voidedAt: null, createdAt: "2026-06-01T10:00:00Z", items: [], ...over,
});
const swapItem = (over: object) => ({ id: "i", equipmentId: null, task: "replace", resetsIntervalId: null, removedTo: null, installedId: null, ...over });

const bike = item({ id: "b", kind: "bike", name: "Rad", isDefault: true });
const chain = item({ id: "c", kind: "part", partType: "chain", name: "Kette", parentId: "b", brand: "Demo", model: "Eins", startKm: 500 });
const sealant = item({ id: "s", kind: "part", partType: "sealant", name: "Dichtmilch", parentId: "b" });
const spare = item({ id: "l", kind: "part", partType: "chain", name: "Kette alt" });
const spareSaddle = item({ id: "ls", kind: "part", partType: "saddle", name: "Sattel alt" });
const lube = interval("i-lube", "c", "lubricate", { postponedAt: "x", postponedExtraKm: 50 });
const own = interval("i-own", "c", "custom", { taskLabel: "Schloss prüfen", source: "custom" });
const checkMilk = interval("i-check", "s", "check_sealant");
const newMilk = interval("i-new", "s", "refresh_sealant");
const context = {
  device: bike,
  parts: [chain, sealant],
  stock: [spare, spareSaddle],
  intervals: [lube, own, checkMilk, newMilk],
  entries: [] as ServiceEntry[],
  todayISO: TODAY,
};
const form = (over: Partial<ServiceForm> = {}): ServiceForm => ({ ...serviceForm("care", TODAY), ...over });

describe("Pflege", () => {
  it("bietet die Arbeiten des Teils an, eigene Erinnerungen mit ihrem Namen, Tauschen nicht", () => {
    const choices = careChoices(chain, context.intervals);
    expect(choices.map(([, label]) => label)).toEqual(["Schmieren", "Reinigen", "Verschleiß messen", "Schloss prüfen", "Eigene Tätigkeit"]);
    expect(choices[3][0]).toBe("custom:i-own");
  });

  it("schlägt vor, was neu zählt, und lässt sich abwählen", () => {
    const state = form({ care: { s: ["refresh_sealant"], c: ["clean"] } });
    expect(resetChoices(state, context).map(({ interval: i, checked }) => [i.id, checked])).toEqual([["i-check", true], ["i-new", true]]);
    const skipped = { ...state, skipped: ["i-check"] };
    expect(resetChoices(skipped, context)[0].checked).toBe(false);
    expect(buildService(skipped, context, null).items).toEqual([
      { equipmentId: "s", task: "refresh_sealant", resetsIntervalId: "i-new" },
      { equipmentId: "c", task: "clean", resetsIntervalId: null },
    ]);
  });

  it("setzt jede Erinnerung nur einmal zurück; eigene und ganzes Rad gehen auch", () => {
    const state = form({ care: { s: ["check_sealant", "refresh_sealant"], c: ["custom:i-own"] }, bikeTasks: ["inspect"] });
    expect(buildService(state, context, null).items).toEqual([
      { equipmentId: "b", task: "inspect", resetsIntervalId: null },
      { equipmentId: "s", task: "check_sealant", resetsIntervalId: "i-check" },
      { equipmentId: "s", task: "refresh_sealant", resetsIntervalId: "i-new" },
      { equipmentId: "c", task: "custom", resetsIntervalId: "i-own" },
    ]);
  });

  it("speichert Kosten in Cent und den km-Stand nur, wenn er abweicht", () => {
    const state = form({ care: { c: ["clean"] }, cost: "59,90", note: " frisch ", odometer: "3.500", workshopName: "nicht gefragt" });
    expect(buildService(state, context, 3400).entry).toEqual({
      bikeId: "b", servicedOn: TODAY, entryKind: "care", odometerKm: 3500, costCents: 5990, note: "frisch", workshopName: null,
    });
    expect(buildService(state, context, 3500).entry.odometerKm).toBeNull();
    expect(buildService({ ...state, odometer: null }, context, 3400).entry.odometerKm).toBeNull();
  });

  it("sagt, was fehlt", () => {
    expect(serviceErrors(form(), context)).toEqual(["Wähl mindestens eine Arbeit aus."]);
    const ok = form({ care: { c: ["clean"] } });
    expect(serviceErrors(ok, context)).toEqual([]);
    for (const bad of [{ date: "" }, { date: "2026-12-30" }, { date: "2025-12-31" }, { cost: "viel" }, { odometer: "x" }, { care: { c: ["custom"] } }]) {
      expect(serviceErrors({ ...ok, ...bad }, context)).toHaveLength(1);
    }
    expect(serviceErrors({ ...ok, care: { c: ["custom"] }, note: "Kettenlinie" }, context)).toEqual([]);
  });
});

describe("Reifentausch", () => {
  const tyre = item({ id: "t", kind: "part", partType: "tire_rear", name: "Reifen hinten", parentId: "b", tireKind: "gravel", tireWidthMm: 45 });
  const tyreContext = { ...context, parts: [tyre], intervals: [] };
  const tyreSwap = (over: object) => form({ kind: "swap", swaps: [{ ...newSwap("t"), ...over }] });
  const installed = (over: object) => buildService(tyreSwap(over), tyreContext, null).swaps[0].installed;

  it("nimmt Art und Breite vom neuen Reifen, bei gleichem Modell vom alten", () => {
    expect(installed({ next: "other", brand: "Demo", model: "Glatt", tireKind: "road", tireWidth: "28" })).toMatchObject({ part: { tireKind: "road", tireWidthMm: 28 } });
    expect(installed({ next: "same" })).toMatchObject({ part: { tireKind: "gravel", tireWidthMm: 45 } });
  });

  it("meldet eine unsinnige Breite", () => {
    expect(serviceErrors(tyreSwap({ next: "other", brand: "Demo", model: "Glatt", tireWidth: "999" }), tyreContext)).toHaveLength(1);
  });
});

describe("Tausch", () => {
  const swap = (over: object = {}) => ({ ...newSwap("c"), ...over });
  const swapForm = (...swaps: ServiceForm["swaps"]) => form({ kind: "swap", swaps });

  it("bietet Verbautes an und leere Plätze, für die etwas im Lager liegt", () => {
    expect(slotOptions(context)).toEqual([["", "Bitte wählen"], ["c", "Kette · Demo Eins"], ["s", "Dichtmilch"], ["type:saddle", "Sattel (gerade keins verbaut)"]]);
    expect(swapNextOptions("c", context).map(([key]) => key)).toEqual(["same", "other", "stock", "none"]);
    expect(swapNextOptions("s", context).map(([key]) => key)).toEqual(["same", "other", "none"]);
    expect(swapNextOptions("type:saddle", context).map(([key]) => key)).toEqual(["stock"]);
  });

  it("gleiches Modell: neues Teil bei 0 mit den Erinnerungen des alten, altes ins Archiv", () => {
    const { swaps, moves, items, entry: head } = buildService(swapForm(swap()), context, null);
    expect(head.entryKind).toBe("swap");
    expect(items).toEqual([]);
    expect(swaps).toEqual([
      {
        oldId: "c",
        removedTo: "archive",
        installed: {
          part: { parentId: "b", partType: "chain", name: "Kette", brand: "Demo", model: "Eins", variant: null, catalogId: null, installedAt: TODAY, startKm: 0 },
          intervals: [
            { task: "lubricate", taskLabel: null, basis: "km", value: 200, source: "default" },
            { task: "custom", taskLabel: "Schloss prüfen", basis: "km", value: 200, source: "custom" },
          ],
        },
      },
    ]);
    expect(moves).toEqual([{ partId: "c", from: { parentId: "b", retiredAt: null }, to: { parentId: null, retiredAt: TODAY } }]);
  });

  it("anderes Modell und aus dem Lager; das alte ins Lager", () => {
    const other = swap({ next: "other", brand: " Neu ", model: "Zwei", catalogId: "k", removedTo: "stock" });
    const draft = buildService(swapForm(other), context, null);
    expect(draft.swaps[0].installed).toMatchObject({ part: { brand: "Neu", model: "Zwei", catalogId: "k", name: "Kette" } });
    expect(draft.moves[0].to).toEqual({ parentId: null, retiredAt: null });

    const fromStock = buildService(swapForm(swap({ next: "stock", stockId: "l" }), { ...newSwap("type:saddle"), stockId: "ls", next: "stock" }), context, null);
    expect(fromStock.swaps.map(({ oldId, removedTo, installed }) => [oldId, removedTo, installed])).toEqual([
      ["c", "archive", { existingId: "l" }],
      [null, null, { existingId: "ls" }],
    ]);
    expect(fromStock.moves.map(({ partId, to }) => [partId, to.parentId])).toEqual([["c", null], ["l", "b"], ["ls", "b"]]);
    expect(buildService(swapForm(swap({ next: "none" })), context, null).swaps[0].installed).toBeNull();
  });

  it("sagt, was fehlt", () => {
    const problems = (...swaps: ServiceForm["swaps"]) => serviceErrors(swapForm(...swaps), context);
    expect(problems(swap())).toEqual([]);
    expect(problems(newSwap(""))).toEqual(["Wähl aus, welches Teil du getauscht hast."]);
    expect(problems(swap(), swap())).toHaveLength(1);
    expect(problems(swap({ next: "other" }))).toHaveLength(1);
    expect(problems(swap({ next: "other", query: "Demo" }))).toHaveLength(1);
    expect(problems(swap({ next: "other", brand: "Nur Marke" }))).toHaveLength(1);
    expect(problems(swap({ next: "stock" }))).toHaveLength(1);
  });

  it("nicht vor dem letzten Einbau: sonst wären Zeiträume verdreht", () => {
    const entries = [entry({ servicedOn: "2026-06-01", items: [swapItem({ installedId: "c", equipmentId: "l", removedTo: "stock" })] })];
    const state = { ...swapForm(swap()), date: "2026-05-01" };
    expect(serviceErrors(state, { ...context, entries })).toEqual(["Kette: Das Datum liegt vor dem Einbau (01.06.2026)."]);
    const voided = [{ ...entries[0], voidedAt: "2026-06-02T00:00:00Z" }];
    expect(serviceErrors(state, { ...context, entries: voided })).toEqual([]);
  });
});

describe("Werkstatt", () => {
  it("kann beides auf einmal und braucht einen Namen", () => {
    const state = form({ kind: "workshop", care: { s: ["refresh_sealant"] }, swaps: [newSwap("c")] });
    expect(serviceErrors(state, context)).toEqual(["Bitte schreib dazu, welche Werkstatt es war."]);
    const named = { ...state, workshopName: " Radladen " };
    expect(serviceErrors(named, context)).toEqual([]);
    const draft = buildService(named, context, null);
    expect(draft.entry).toMatchObject({ entryKind: "workshop", workshopName: "Radladen" });
    expect([draft.items.length, draft.swaps.length]).toEqual([2, 1]);
  });

  it("ein leer gelassener Tausch zählt nicht, wenn es andere Arbeiten gibt", () => {
    const state = form({ kind: "workshop", workshopName: "x", care: { c: ["clean"] }, swaps: [newSwap("")] });
    expect(serviceErrors(state, context)).toEqual([]);
    expect(buildService(state, context, null).swaps).toEqual([]);
  });
});

describe("Servicebuch", () => {
  const fresh = item({ id: "n", kind: "part", partType: "chain", name: "Kette", parentId: "b", brand: "Neu", model: "Zwei", installedAt: "2026-06-01" });
  const gone = { ...chain, parentId: null, retiredAt: "2026-06-01" };
  const swapped = entry({ entryKind: "swap", items: [swapItem({ equipmentId: "c", removedTo: "archive", installedId: "n" })] });

  it("nur dieses Rad, neueste zuerst, Stornierte auf Wunsch", () => {
    const entries = [
      entry({ id: "alt", servicedOn: "2026-01-02" }),
      entry({ id: "früh", createdAt: "2026-06-01T08:00:00Z" }),
      entry({ id: "spät", createdAt: "2026-06-01T09:00:00+00:00" }),
      entry({ id: "storno", voidedAt: "x" }),
      entry({ id: "fremd", bikeId: "x" }),
    ];
    expect(servicesOf("b", entries, false).map((e) => e.id)).toEqual(["spät", "früh", "alt"]);
    expect(servicesOf("b", entries, true)).toHaveLength(4);
  });

  it("beschreibt Pflege je Teil, jede Arbeit einmal", () => {
    const items = [
      swapItem({ equipmentId: "s", task: "refresh_sealant", resetsIntervalId: "i-check" }),
      swapItem({ equipmentId: "s", task: "refresh_sealant", resetsIntervalId: "i-new" }),
      swapItem({ equipmentId: "c", task: "custom", resetsIntervalId: "i-own" }),
      swapItem({ equipmentId: "b", task: "inspect" }),
      swapItem({ equipmentId: null, task: "clean" }),
    ];
    expect(entryLines(entry({ items }), [bike, chain, sealant], context.intervals)).toEqual([
      "Dichtmilch: Dichtmilch erneuern", "Kette: Schloss prüfen", "Ganzes Rad: Durchsehen", "Entferntes Teil: Reinigen",
    ]);
  });

  it("beschreibt Tausch, Einbau und Ausbau", () => {
    const lines = (over: object) => entryLines(entry({ items: [swapItem(over)] }), [bike, gone, fresh], []);
    expect(lines({ equipmentId: "c", removedTo: "archive", installedId: "n" })).toEqual(["Kette getauscht. Neu: Neu Zwei. Alt: Archiv."]);
    expect(lines({ equipmentId: "c", removedTo: "stock" })).toEqual(["Kette ausgebaut. Alt: Lager."]);
    expect(lines({ installedId: "n" })).toEqual(["Kette eingebaut. Neu: Neu Zwei."]);
  });

  it("nennt Quelle, Werkstatt, km-Stand und Kosten", () => {
    const text = entryMeta(entry({ entryKind: "workshop", workshopName: "Radladen", costCents: 5990 }), 3500);
    expect(text.replace(/\u00a0/g, " ")).toBe("Werkstatt: Radladen · 3.500 km · 59,90 € · selbst dokumentiert");
    expect(entryMeta(entry({ odometerKm: 10, origin: "workshop" }), 3500)).toBe("Pflege · 10 km · von Werkstatt bestätigt");
    expect(entryMeta(entry({}), null)).toBe("Pflege · selbst dokumentiert");
  });

  it("Storno: Pflege braucht nichts, beim Tausch kommt das alte Teil zurück", () => {
    expect(cancelPlan(entry({ items: [swapItem({ equipmentId: "c", task: "lubricate" })] }), [], [bike, chain])).toEqual({ moves: [] });
    expect(cancelPlan(swapped, [swapped], [bike, gone, fresh])).toEqual({
      moves: [
        { partId: "c", from: { parentId: null, retiredAt: "2026-06-01" }, to: { parentId: "b", retiredAt: null } },
        // Dieser Eintrag hat es angelegt: ohne ihn gab es das Teil nie.
        { partId: "n", from: { parentId: "b", retiredAt: null }, to: { parentId: null, retiredAt: "2026-06-01" } },
      ],
    });
  });

  it("Storno: ein Teil aus dem Lager geht ins Lager zurück", () => {
    const plan = cancelPlan(swapped, [swapped], [bike, gone, { ...fresh, installedAt: "2026-01-01" }]);
    expect("moves" in plan && plan.moves[1].to).toEqual({ parentId: null, retiredAt: null });
    const sameDay = entry({ id: "e0", createdAt: "2026-06-01T08:00:00Z", items: [swapItem({ equipmentId: "n", removedTo: "stock" })] });
    const back = cancelPlan(swapped, [swapped, sameDay], [bike, gone, fresh]);
    expect("moves" in back && back.moves[1].to).toEqual({ parentId: null, retiredAt: null });
  });

  it("Storno geht nicht, wenn danach schon wieder getauscht wurde", () => {
    const later = entry({ id: "e2", createdAt: "2026-07-01T10:00:00Z", items: [swapItem({ equipmentId: "n", removedTo: "archive" })] });
    expect(cancelPlan(swapped, [swapped, later], [bike, gone, fresh])).toEqual({ blocked: expect.stringContaining("späteren Tausch") });
    expect(cancelPlan(swapped, [swapped, { ...later, voidedAt: "x" }], [bike, gone, fresh])).toHaveProperty("moves");
    // Das alte Teil ist gelöscht: Storno ließe den Platz leer.
    const orphan = entry({ entryKind: "swap", items: [swapItem({ equipmentId: null, removedTo: "stock", installedId: "n" })] });
    expect(cancelPlan(orphan, [orphan], [bike, fresh])).toEqual({ blocked: expect.stringContaining("gibt es nicht mehr") });
    // von Hand ist inzwischen ein drittes verbaut
    expect(cancelPlan(swapped, [swapped], [bike, gone, { ...chain, id: "drei" }])).toHaveProperty("blocked");
    expect(cancelPlan(swapped, [swapped], [bike, gone, { ...fresh, parentId: null }])).toHaveProperty("blocked");
  });

  it("Bearbeiten: vorbelegt, geprüft, gespeichert", () => {
    const source = entry({ entryKind: "workshop", workshopName: "Radladen", costCents: 5990, odometerKm: 3500, note: "ok" });
    const state = entryFormFrom(source);
    expect(state).toEqual({ date: "2026-06-01", odometer: "3.500", workshopName: "Radladen", cost: "59,90", note: "ok" });
    expect(entryPatchErrors(state, source, context)).toEqual([]);
    expect(entryPatchErrors({ ...state, workshopName: "", date: "2027-01-01" }, source, context)).toHaveLength(2);
    expect(buildEntryPatch({ ...state, cost: "", odometer: null }, null)).toEqual({
      servicedOn: "2026-06-01", odometerKm: null, workshopName: "Radladen", costCents: null, note: "ok",
    });
  });
});

describe("Fällig-Liste", () => {
  const shoe = item({ id: "sh", kind: "shoe", name: "Schuh" });
  const rides = [{ activityId: "1", date: "2026-02-01", km: 170, sport: "ride" }] as never[];
  const evaluated = (over: object = {}) =>
    evaluateEquipment({
      equipment: [bike, { ...chain, startKm: 0 }, sealant, shoe],
      intervals: [lube, { ...own, value: 100 }, { ...checkMilk, value: 5000 }, interval("i-shoe", "sh", "replace", { value: 1 })].map((i) => ({ ...i, postponedAt: null })),
      entries: [], rides, todayISO: TODAY, ...over,
    });

  it("sortiert über alle Räder nach Dringlichkeit", () => {
    const { devices, shoes } = evaluated();
    const { due, soon, later } = dueGroups(devices, shoes);
    expect(due.map((row) => [row.view.item.id, row.deviceName])).toEqual([["c", "Rad"]]);
    expect(soon.map((row) => row.row.interval.id)).toEqual(["i-lube"]);
    expect(later.map((row) => row.row.interval.id)).toEqual(["i-check", "i-shoe"]);
    expect(dueGroups(evaluated({ rides: null }).devices, [])).toEqual({ due: [], soon: [], later: [] });
  });

  it("„erledigt“ trägt heute eine Pflege ein", () => {
    const { devices, shoes } = evaluated();
    const { due, soon } = dueGroups(devices, shoes);
    expect(doneDraft(soon[0], context.intervals, TODAY)).toEqual({
      entry: { bikeId: "b", servicedOn: TODAY, entryKind: "care" },
      items: [{ equipmentId: "c", task: "lubricate", resetsIntervalId: "i-lube" }],
      swaps: [], moves: [],
    });
    expect(doneDraft(due[0], context.intervals, TODAY).items[0]).toEqual({ equipmentId: "c", task: "custom", resetsIntervalId: "i-own" });
  });
});
