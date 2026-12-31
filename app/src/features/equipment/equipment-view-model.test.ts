/* Tests: features/equipment/equipment-view-model.ts (Fahrplan 35 E4). */

import { describe, expect, it } from "vitest";
import type { Equipment } from "../../api/supabase/equipment";
import type { CatalogPart } from "../../api/supabase/part-catalog";
import type { EquipmentInterval } from "../../api/supabase/equipment-intervals";
import { PART_TYPES, TASKS } from "../../core/equipment-defaults.js";
import { PART_LABELS, TASK_LABELS } from "./equipment-tasks";
import {
  addablePartTypes,
  bannerText,
  buildIndoorSetup,
  buildPartFields,
  indoorErrors,
  indoorFormFrom,
  buildBikeSetup,
  emptyWizard,
  groupPlaceholders,
  historyHint,
  intervalErrors,
  intervalFieldsFrom,
  partErrors,
  partFormFrom,
  intervalTitle,
  isPlaceholder,
  parseNumber,
  partChoices,
  partPlacement,
  partSubtitle,
  planPreview,
  postponedText,
  remainingText,
  searchCatalog,
  setupOf,
  wizardErrors,
  wizardFromBike,
  type WizardState,
} from "./equipment-view-model";

const part = (over: Partial<Equipment> = {}) =>
  ({ id: "p", kind: "part", partType: "saddle", name: "Sattel", brand: null, model: null, variant: null, catalogId: null, ...over }) as Equipment;

const wizard = (over: Partial<WizardState> = {}): WizardState => ({
  ...emptyWizard(),
  name: "Nuroad",
  bikeType: "gravel",
  purchasedOn: "2025-04-01",
  chainCare: "wax",
  tireSetup: "tube",
  shifting: "mechanical",
  ...over,
});

describe("Reifen im Teil-Formular", () => {
  const tyre = part({ partType: "tire_rear", name: "Reifen hinten", tireKind: "road", tireWidthMm: 28, installedAt: "2026-01-01", startKm: 0 });
  const device = { kind: "bike", installedAt: null, startKm: 0 } as Equipment;

  it("zeigt das Gespeicherte, speichert es wieder und prüft die Breite", () => {
    const form = partFormFrom(tyre, device, "tire_rear");
    expect(form).toMatchObject({ tireKind: "road", tireWidth: "28" });
    expect(buildPartFields({ ...form, tireKind: "gravel", tireWidth: "45" }, device, tyre)).toMatchObject({ tireKind: "gravel", tireWidthMm: 45 });
    expect(partErrors({ ...form, tireWidth: "5" }, tyre, "2026-12-29")).toHaveLength(1);
    expect(partFormFrom(null, device, "tire_front")).toMatchObject({ tireKind: "", tireWidth: "" });
  });
});

describe("Bezeichnungen", () => {
  it("jede Teile-Art und jede Tätigkeit hat genau einen deutschen Text", () => {
    expect(Object.keys(PART_LABELS).sort()).toEqual([...PART_TYPES].sort());
    expect(Object.keys(TASK_LABELS).sort()).toEqual([...TASKS].sort());
  });
});

describe("Texte", () => {
  it("remainingText: Rest, heute, überfällig, unbekannt", () => {
    expect(remainingText({ status: "ok", share: 0.5, remaining: { km: 99.6 } })).toBe("noch 100 km");
    expect(remainingText({ status: "due", share: 1.5, remaining: { km: -100.2 } })).toBe("seit 100 km fällig");
    expect(remainingText({ status: "due", share: 1, remaining: { km: -0.2 } })).toBe("jetzt fällig");
    expect(remainingText({ status: "ok", share: 0.5, remaining: { days: 1 } })).toBe("noch 1 Tag");
    expect(remainingText({ status: "due", share: 1, remaining: { days: 0 } })).toBe("heute fällig");
    expect(remainingText({ status: "due", share: 1.1, remaining: { days: -12 } })).toBe("seit 12 Tagen fällig");
    expect(remainingText({ status: "due", share: 1.1, remaining: { days: -1 } })).toBe("seit 1 Tag fällig");
    expect(remainingText({ status: "unknown", share: 0, remaining: {} })).toBe("—");
    // noch nicht fällig, aber auf 0 gerundet: nie „noch 0 km"
    expect(remainingText({ status: "soon", share: 0.999, remaining: { km: 0.3 } })).toBe("noch 1 km");
  });

  it("intervalTitle: Tätigkeit und Abstand, eigener Text gewinnt", () => {
    expect(intervalTitle({ task: "lubricate", taskLabel: null, basis: "km", value: 1200 })).toBe("Schmieren alle 1.200 km");
    expect(intervalTitle({ task: "custom", taskLabel: "Akku laden", basis: "days", value: 30 })).toBe("Akku laden alle 30 Tage");
    expect(intervalTitle({ task: "clean", taskLabel: null, basis: "days", value: 1 })).toBe("Reinigen jeden Tag");
  });

  it("bannerText zählt richtig, auch einzeln", () => {
    expect(bannerText(0, 0)).toBeNull();
    expect(bannerText(1, 0)).toBe("1 Teil fällig");
    expect(bannerText(3, 2)).toBe("3 Teile fällig, 2 bald");
    expect(bannerText(0, 1)).toBe("1 Teil bald fällig");
  });

  it("partSubtitle und Platzhalter", () => {
    expect(partSubtitle(part())).toBeNull();
    expect(partSubtitle(part({ brand: "Demo", model: "Eins", variant: "145" }))).toBe("Demo Eins · 145");
    expect(isPlaceholder(part())).toBe(false); // nichts eingetragen
    expect(isPlaceholder(part({ brand: "Demo", model: "Eins" }))).toBe(true);
    expect(isPlaceholder(part({ brand: "Demo", model: "Eins", catalogId: "c" }))).toBe(false);
    expect(isPlaceholder(part({ brand: "Demo", model: "Eins", partType: "custom" }))).toBe(false);
  });

  it("parseNumber: Komma erlaubt, Unsinn und Negatives nicht", () => {
    expect(parseNumber("12,5")).toBe(12.5);
    expect(parseNumber("172.5")).toBe(172.5);
    // so zeigt die Seite selbst km an
    expect(parseNumber("3.500")).toBe(3500);
    expect(parseNumber("12.345,6")).toBe(12345.6);
    expect(parseNumber("")).toBeNull();
    expect(parseNumber("abc")).toBeNull();
    expect(parseNumber("-3")).toBeNull();
  });
});

describe("Rad-Assistent", () => {
  it("Schlauch: keine Dichtmilch; Verschleißteile vorausgewählt, der Rest nicht", () => {
    const choices = partChoices(wizard());
    const types = choices.map((c) => c.partType);
    expect(types).not.toContain("sealant");
    expect(choices.find((c) => c.partType === "chain")).toMatchObject({ selected: true, extra: false });
    expect(choices.find((c) => c.partType === "headset")).toMatchObject({ selected: false, extra: true });
    expect(choices.find((c) => c.partType === "chain")?.installedOn).toBeNull();
  });

  it("eigene Auswahl überschreibt den Vorschlag", () => {
    const choices = partChoices(wizard({ picks: { chain: { selected: false }, headset: { selected: true, installedOn: "2026-05-01" } } }));
    expect(choices.find((c) => c.partType === "chain")?.selected).toBe(false);
    expect(choices.find((c) => c.partType === "headset")).toMatchObject({ selected: true, installedOn: "2026-05-01" });
  });

  it("Wachs + Schlauch ergibt den passenden Plan", () => {
    const plan = planPreview(wizard());
    expect(plan.find((p) => p.partType === "chain")?.lines).toEqual(["Schmieren alle 240 km", "Verschleiß messen alle 500 km"]);
    expect(plan.map((p) => p.partType)).not.toContain("sealant");
  });

  it("Fehlertexte je Schritt", () => {
    const empty = emptyWizard();
    expect(wizardErrors(empty, 0, "2026-12-29", null)).toHaveLength(2);
    expect(wizardErrors(wizard(), 0, "2026-12-29", null)).toEqual([]);
    expect(wizardErrors(wizard({ purchasedOn: "2027-01-01" }), 0, "2026-12-29", null)).toHaveLength(1);
    expect(wizardErrors(wizard({ odometer: "x" }), 0, "2026-12-29", 0)).toHaveLength(1);
    // km-Stand ohne geladene Fahrten: Abzug unmöglich, also nicht raten
    expect(wizardErrors(wizard({ odometer: "3000" }), 0, "2026-12-29", null)).toHaveLength(1);
    expect(wizardErrors(empty, 1, "2026-12-29", null)).toHaveLength(1);
    expect(wizardErrors(wizard(), 1, "2026-12-29", null)).toEqual([]);
    const early = wizard({ picks: { chain: { installedOn: "2024-01-01" } } });
    expect(wizardErrors(early, 2, "2026-12-29", null)).toHaveLength(1);
    expect(wizardErrors(wizard({ picks: { chain: { installedOn: "" } } }), 2, "2026-12-29", null)).toHaveLength(1);
    const late = wizard({ picks: { chain: { installedOn: "2027-01-01" } } });
    expect(wizardErrors(late, 2, "2026-12-29", null)).toHaveLength(1);
  });

  it("buildBikeSetup: seit Kauf verbaut = Kaufdatum + Start-km, getauscht = eigenes Datum ohne Start-km", () => {
    const state = wizard({ odometer: "3500", picks: { chain: { installedOn: "2026-11-01" } } });
    const setup = buildBikeSetup(state, { bike: null, isDefault: true, recordedKm: 1200 });
    expect(setup.deviceId).toBeNull();
    expect(setup.device).toMatchObject({
      kind: "bike",
      name: "Nuroad",
      bikeType: "gravel",
      isDefault: true,
      installedAt: "2025-04-01",
      startKm: 2300,
      chainCare: "wax",
    });
    const chain = setup.parts.find((p) => p.partType === "chain")!;
    expect(chain).toMatchObject({ name: "Kette", installedAt: "2026-11-01", startKm: 0 });
    expect(chain.intervals[0]).toEqual({ task: "lubricate", basis: "km", value: 240, source: "default" });
    expect(setup.parts.find((p) => p.partType === "cassette")).toMatchObject({ installedAt: "2025-04-01", startKm: 2300 });
  });

  it("bestehendes Rad: behält Standard-Kennzeichen und füllt die Maske vor", () => {
    const bike = part({
      id: "b",
      kind: "bike",
      partType: null,
      name: "Cube",
      bikeType: "gravel",
      crankLengthMm: 170,
      notes: "x",
      installedAt: null,
      startKm: 0,
    });
    const state = wizardFromBike(bike);
    expect(state).toMatchObject({ name: "Cube", bikeType: "gravel", crank: "170", notes: "x", purchasedOn: "" });
    const setup = buildBikeSetup({ ...state, ...wizard({ name: "Cube" }) }, { bike, isDefault: false, recordedKm: null });
    expect(setup.deviceId).toBe("b");
    expect(setup.device).not.toHaveProperty("isDefault");
    // noch kein Standardrad: dieses wird es
    expect(buildBikeSetup(state, { bike, isDefault: true, recordedKm: null }).device?.isDefault).toBe(true);
  });

  it("Rad ändern: leerer km-Stand behält die alten Start-km, Teile bleiben unangetastet", () => {
    const bike = part({ id: "b", kind: "bike", bikeType: "gravel", startKm: 2300, crankLengthMm: null });
    const context = { bike, isDefault: false, recordedKm: 100, withParts: false };
    expect(buildBikeSetup(wizard(), context)).toMatchObject({ device: { startKm: 2300 }, parts: [] });
    expect(buildBikeSetup(wizard({ odometer: "3000" }), context).device?.startKm).toBe(2900);
  });

  it("Teile seit Kauf ziehen mit, wenn Kaufdatum oder km-Stand korrigiert wird", () => {
    const bike = part({ id: "b", kind: "bike", bikeType: "gravel", startKm: 4, installedAt: "2025-04-01", crankLengthMm: null });
    const same = part({ id: "same", parentId: "b", startKm: 4, installedAt: "2025-04-01" });
    const swapped = part({ id: "swapped", parentId: "b", startKm: 0, installedAt: "2026-05-01" });
    const other = part({ id: "other", parentId: "x", startKm: 4, installedAt: "2025-04-01" });
    const equipment = [bike, same, swapped, other];
    const context = { bike, isDefault: false, recordedKm: 0, withParts: false, equipment };
    expect(buildBikeSetup(wizard({ odometer: "3.500" }), context).follow).toEqual({
      partIds: ["same"],
      from: { installedAt: "2025-04-01", startKm: 4 },
      to: { installedAt: "2025-04-01", startKm: 3500 },
    });
    expect(buildBikeSetup(wizard(), context).follow).toBeUndefined();
  });

  it("setupOf liest die Antworten aus einer Zeile", () => {
    expect(setupOf(part({ kind: "bike", chainCare: "oil", tireSetup: null, shifting: null }))).toEqual({
      kind: "bike",
      chainCare: "oil",
      tireSetup: null,
      shifting: null,
    });
  });
});

describe("Teile-Liste", () => {
  const entry = (id: string, brand: string, model: string, variant = "") =>
    ({ id, partType: "saddle", brand, model, variant, specs: {}, modelKey: null }) as CatalogPart;
  const list = [entry("1", "Demo", "Eins", "145"), entry("2", "Demo", "Zwei"), entry("3", "Andere", "Eins")];

  it("sucht jedes Wort in Marke, Modell und Größe", () => {
    expect(searchCatalog(list, "demo eins").map((e) => e.id)).toEqual(["1"]);
    expect(searchCatalog(list, "145").map((e) => e.id)).toEqual(["1"]);
    expect(searchCatalog(list, " ").map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(searchCatalog(list, "nix")).toEqual([]);
  });

  it("fasst gleiche Platzhalter zusammen, groß/klein egal", () => {
    const groups = groupPlaceholders([
      part({ id: "a", brand: "Demo", model: "Eins" }),
      part({ id: "b", brand: "demo ", model: "EINS" }),
      part({ id: "c", brand: "Demo", model: "Eins", variant: "145" }),
      part({ id: "d", brand: "Demo", model: "Eins", partType: "chain" }),
    ]);
    expect(groups.map((g) => g.map((p) => p.id))).toEqual([["a", "b"], ["c"], ["d"]]);
  });
});

describe("Teil einbauen", () => {
  const bike = part({ id: "b", kind: "bike", partType: null, tireSetup: "tube", installedAt: "2025-04-01", startKm: 2300 });

  it("seit Kauf verbaut übernimmt Datum und Start-km des Rads", () => {
    expect(partPlacement(bike, true, "", null)).toEqual({ installedAt: "2025-04-01", startKm: 2300 });
    expect(partPlacement(bike, false, "2026-05-01", null)).toEqual({ installedAt: "2026-05-01", startKm: 0 });
  });

  it("beim Ändern bleiben die Start-km, solange das Datum bleibt", () => {
    const old = part({ installedAt: "2026-05-01", startKm: 700 });
    expect(partPlacement(bike, false, "2026-05-01", old)).toEqual({ installedAt: "2026-05-01", startKm: 700 });
    expect(partPlacement(bike, false, "2026-06-01", old)).toEqual({ installedAt: "2026-06-01", startKm: 0 });
    // Einbau war unbekannt und bleibt es
    expect(partPlacement(bike, false, "", part({ installedAt: null, startKm: 5 }))).toEqual({ installedAt: null, startKm: 5 });
  });

  it("Maske: vorbelegen, prüfen, Felder bauen", () => {
    const fresh = partFormFrom(null, bike, "saddle");
    expect(fresh).toMatchObject({ partType: "saddle", sincePurchase: true });
    expect(partErrors(fresh, null, "2026-12-29")).toEqual([]);
    expect(partErrors({ ...fresh, sincePurchase: false }, null, "2026-12-29")).toHaveLength(1);
    expect(partErrors({ ...fresh, sincePurchase: false, installedOn: "2027-01-01" }, null, "2026-12-29")).toHaveLength(1);
    expect(partErrors({ ...fresh, brand: "Demo" }, null, "2026-12-29")).toHaveLength(1);
    expect(partErrors({ ...fresh, partType: "custom" }, null, "2026-12-29")).toHaveLength(1);
    expect(buildPartFields({ ...fresh, brand: "Demo ", model: "Eins" }, bike, null)).toEqual({
      name: "Sattel",
      brand: "Demo",
      model: "Eins",
      variant: null,
      catalogId: null,
      installedAt: "2025-04-01",
      startKm: 2300,
    });

    // Text in der Suche, aber nichts gewählt: nicht stillschweigend ohne Marke speichern
    expect(partErrors({ ...fresh, query: "Demo" }, null, "2026-12-29")).toHaveLength(1);
    expect(partErrors({ ...fresh, query: "Demo", brand: "Demo", model: "Eins" }, null, "2026-12-29")).toEqual([]);

    const named = part({ name: "Mein Sattel" });
    expect(buildPartFields(partFormFrom(named, bike, "saddle"), bike, named).name).toBe("Mein Sattel");

    const undated = part({ installedAt: null, startKm: 5 });
    const form = partFormFrom(undated, bike, "saddle");
    expect(form.sincePurchase).toBe(false);
    expect(partErrors(form, undated, "2026-12-29")).toEqual([]);
    expect(buildPartFields(form, bike, undated)).toMatchObject({ installedAt: null, startKm: 5 });
  });

  it("bietet nur passende, noch fehlende Arten an; Eigenes geht immer", () => {
    const types = addablePartTypes(bike, ["chain", "custom"]);
    expect(types).not.toContain("chain");
    expect(types).not.toContain("sealant"); // Schlauch
    expect(types).toContain("saddle");
    expect(types.at(-1)).toBe("custom");
    expect(addablePartTypes(part({ kind: "trainer" }), [])).toEqual(["cog", "custom"]);
    const smart = addablePartTypes(part({ kind: "smart_bike" }), []);
    expect(smart).toContain("pedals");
    expect(smart).not.toContain("cog");
  });
});

describe("Intervalle", () => {
  it("prüft die Eingaben", () => {
    const draft = { task: "clean", taskLabel: "", basis: "km" as const, value: "200" };
    expect(intervalErrors(draft)).toEqual([]);
    expect(intervalErrors({ ...draft, value: "0" })).toHaveLength(1);
    expect(intervalErrors({ ...draft, value: "" })).toHaveLength(1);
    expect(intervalErrors({ ...draft, task: "custom" })).toHaveLength(1);
    expect(intervalErrors({ ...draft, task: "custom", taskLabel: "Akku laden" })).toEqual([]);
  });

  it("ein neuer Abstand hebt die Verschiebung auf, ein neuer Text nicht", () => {
    const old = { basis: "km", value: 200 } as EquipmentInterval;
    const draft = { task: "clean", taskLabel: "alt", basis: "km" as const, value: "200" };
    expect(intervalFieldsFrom(draft, old)).toEqual({ task: "clean", taskLabel: null, basis: "km", value: 200, source: "custom" });
    expect(intervalFieldsFrom({ ...draft, value: "300" }, old)).toMatchObject({ value: 300, postponedAt: null });
    expect(intervalFieldsFrom({ ...draft, value: "300" }, null)).not.toHaveProperty("postponedAt");
  });

  it("nennt die Verschiebung", () => {
    const base = { basis: "days" as const, value: 30, postponedUntil: "2027-01-05", postponedExtraKm: null };
    expect(postponedText(base)).toBe("verschoben bis 05.01.2027");
    expect(postponedText({ basis: "km", value: 1200, postponedUntil: null, postponedExtraKm: 100 })).toBe(
      "verschoben auf 1.300 km",
    );
  });
});

describe("historyHint", () => {
  const view = (startKm: number, missing: string | null, basis = "km") => ({
    item: { startKm },
    intervals: [{ interval: { basis }, usage: { missingHistoryBefore: missing } }],
  });
  it("nur wenn Fahrten fehlen und kein Start-km eingetragen ist", () => {
    expect(historyHint([view(0, "2026-01-05")])).toContain("05.01.2026");
    expect(historyHint([view(2300, "2026-01-05")])).toBeNull();
    expect(historyHint([view(0, null)])).toBeNull();
    expect(historyHint([view(0, "2026-01-05", "days")])).toBeNull();
  });
});

describe("Rolle und Smart-Bike", () => {
  const form = { kind: "trainer" as const, name: "Rolle", trainerType: "direct_drive" as const, mountedBikeId: "b", since: "2026-01-01" };
  const device = part({ id: "t", kind: "trainer", trainerType: "wheel_on", mountedBikeId: "b", installedAt: "2025-01-01" });

  it("füllt die Maske vor; das einzige Rad steht schon auf der Rolle", () => {
    expect(indoorFormFrom(null, [part({ id: "b" })]).mountedBikeId).toBe("b");
    expect(indoorFormFrom(null, [part({ id: "b" }), part({ id: "c" })]).mountedBikeId).toBe("");
    expect(indoorFormFrom(device, [])).toMatchObject({ trainerType: "wheel_on", mountedBikeId: "b", since: "2025-01-01" });
  });

  it("prüft die Eingaben, das Smart-Bike braucht keine Befestigung", () => {
    expect(indoorErrors(form, "2026-12-29")).toEqual([]);
    expect(indoorErrors({ ...form, name: " ", trainerType: null, since: "" }, "2026-12-29")).toHaveLength(3);
    expect(indoorErrors({ ...form, kind: "smart_bike", trainerType: null }, "2026-12-29")).toEqual([]);
  });

  it("nur der Direktantrieb bekommt eine eigene Kassette", () => {
    const types = (setup: ReturnType<typeof buildIndoorSetup>) => setup.parts.map((p) => p.partType);
    expect(types(buildIndoorSetup(form, null, true))).toEqual(["cog"]);
    expect(types(buildIndoorSetup({ ...form, trainerType: "wheel_on" }, null, true))).toEqual([]);
    expect(types(buildIndoorSetup(form, device, false))).toEqual([]);
  });

  it("Smart-Bike ohne Rollen-Felder, beim Ändern bleibt das Standard-Kennzeichen", () => {
    expect(buildIndoorSetup({ ...form, kind: "smart_bike" }, null, false).device).toMatchObject({
      trainerType: null,
      mountedBikeId: null,
      isDefault: false,
    });
    expect(buildIndoorSetup(form, device, false).device).not.toHaveProperty("isDefault");
  });
});
