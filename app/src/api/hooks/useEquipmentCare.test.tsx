/* Tests: api/hooks/useEquipmentCare.ts — Anlegen über mehrere Tabellen, Intervalle, Standard, Platzhalter. */

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Equipment, EquipmentInput, PartInput } from "../supabase/equipment";
import type { IntervalInput } from "../supabase/equipment-intervals";

const log: string[] = [];
let failing: string[] = [];
let loads = 0;
let sentIntervals: IntervalInput[] = [];
let sentParts: PartInput[] = [];

const answer = <T extends object>(name: string, value: T) => {
  log.push(name);
  return failing.includes(name)
    ? { ok: false as const, error: { code: "UNKNOWN" as const, message: `${name} kaputt` } }
    : { ok: true as const, ...value };
};

vi.mock("../supabase/equipment", () => ({
  createEquipment: async (_: string, input: EquipmentInput) => answer("rad", { equipment: { id: "rad-neu", ...input } }),
  createParts: async (_: string, inputs: PartInput[]) => {
    sentParts = inputs;
    // Absichtlich verdrehte Reihenfolge: darauf darf sich nichts verlassen.
    return answer("teile", { parts: inputs.map((p) => ({ ...p, id: `id-${p.partType}` })).reverse() });
  },
  updateEquipment: async (id: string, input: Partial<EquipmentInput>) =>
    answer(`update ${id}${input.isDefault === undefined ? "" : ` ${input.isDefault}`}`, { equipment: { id } }),
  moveParts: async (ids: string[], to: { startKm: number }) => answer(`move ${ids.join("+")} ${to.startKm}`, {}),
  deleteEquipment: async (id: string) => answer(`delete ${id}`, { deletedId: id }),
  getPlaceholderParts: async () => answer("platzhalter", { parts: [] }),
  linkToCatalog: async (ids: string[], catalogId: string) => answer(`link ${ids.join("+")} ${catalogId}`, { linked: 1 }),
}));
vi.mock("../supabase/equipment-intervals", () => ({
  getIntervals: async () => {
    loads += 1;
    return { ok: true, intervals: [{ id: "i1" }] };
  },
  createIntervals: async (_: string, inputs: IntervalInput[]) => {
    sentIntervals = inputs;
    return answer("intervalle", { intervals: [] });
  },
  updateInterval: async (id: string) => answer(`interval ${id}`, { interval: { id } }),
  deleteInterval: async (id: string) => answer(`weg ${id}`, { deletedId: id }),
}));
vi.mock("../supabase/equipment-service-log", () => ({ getServiceLog: async () => ({ ok: true, entries: [{ id: "s1" }] }) }));
vi.mock("../supabase/part-catalog", () => ({
  getCatalogParts: async (partType: string) => ({ ok: true, parts: [{ id: `kat-${partType}` }] }),
  ensureCatalogPart: async () => answer("eintrag", { part: { id: "kat" } }),
}));

const { createHarness } = await import("../../test/harness");
const { saveEquipmentSetup, switchDefault, useCatalogParts, useEquipmentSetup, useOwnIntervals, useOwnServiceLog, usePlaceholderParts } =
  await import("./useEquipmentCare");

const draft = (partType: string, task: string) => ({
  partType,
  name: partType,
  installedAt: "2026-01-01",
  startKm: 0,
  intervals: [{ task, basis: "km" as const, value: 200 }],
});
const DEVICE = { kind: "bike" as const, name: "Rad", bikeType: "gravel" as const };

beforeEach(() => {
  log.length = 0;
  failing = [];
  loads = 0;
  sentIntervals = [];
  sentParts = [];
});

describe("saveEquipmentSetup", () => {
  it("legt Rad, Teile und Intervalle an, jedes Intervall am richtigen Teil", async () => {
    const setup = { deviceId: null, device: DEVICE, parts: [draft("chain", "lubricate"), draft("saddle", "grease")] };
    expect(await saveEquipmentSetup("p", setup)).toEqual({ deviceId: "rad-neu" });
    expect(sentParts.map((p) => p.parentId)).toEqual(["rad-neu", "rad-neu"]);
    expect(sentParts[0]).not.toHaveProperty("intervals");
    expect(sentIntervals.map((i) => [i.equipmentId, i.task])).toEqual([
      ["id-chain", "lubricate"],
      ["id-saddle", "grease"],
    ]);
    expect(log).toEqual(["rad", "teile", "intervalle"]);
  });

  it("räumt nach einem Fehler alles neu Angelegte weg", async () => {
    failing = ["intervalle"];
    const setup = { deviceId: null, device: DEVICE, parts: [draft("chain", "lubricate")] };
    await expect(saveEquipmentSetup("p", setup)).rejects.toThrow("intervalle kaputt");
    expect(log.slice(3).sort()).toEqual(["delete id-chain", "delete rad-neu"]);
  });

  it("sagt es, wenn das Aufräumen scheitert", async () => {
    failing = ["teile", "delete rad-neu"];
    await expect(saveEquipmentSetup("p", { deviceId: null, device: DEVICE, parts: [] })).rejects.toThrow("stehen geblieben");
  });

  it("bestehendes Rad: wird erst zuletzt geändert und nie gelöscht", async () => {
    await saveEquipmentSetup("p", { deviceId: "alt", device: DEVICE, parts: [draft("chain", "lubricate")] });
    expect(log).toEqual(["teile", "intervalle", "update alt"]);
    log.length = 0;
    failing = ["teile"];
    await expect(saveEquipmentSetup("p", { deviceId: "alt", device: DEVICE, parts: [draft("chain", "x")] })).rejects.toThrow();
    expect(log).toEqual(["teile"]);
  });
});

describe("saveEquipmentSetup: mitziehende Teile", () => {
  const follow = {
    partIds: ["a", "b"],
    from: { installedAt: "2025-01-01", startKm: 4 },
    to: { installedAt: "2025-01-01", startKm: 3500 },
  };

  it("ändert erst die Teile, dann das Rad", async () => {
    await saveEquipmentSetup("p", { deviceId: "alt", device: DEVICE, parts: [], follow });
    expect(log.slice(-2)).toEqual(["move a+b 3500", "update alt"]);
  });

  it("dreht die Teile zurück, wenn das Rad scheitert", async () => {
    failing = ["update alt"];
    await expect(saveEquipmentSetup("p", { deviceId: "alt", device: DEVICE, parts: [], follow })).rejects.toThrow("update alt kaputt");
    expect(log.slice(-3)).toEqual(["move a+b 3500", "update alt", "move a+b 4"]);
  });
});

describe("switchDefault", () => {
  it("wählt erst das alte ab, dann das neue an", async () => {
    await switchDefault("a", "b");
    expect(log).toEqual(["update a false", "update b true"]);
  });

  it("stellt das alte wieder her, wenn das neue scheitert", async () => {
    failing = ["update b true"];
    await expect(switchDefault("a", "b")).rejects.toThrow();
    expect(log.at(-1)).toBe("update a true");
  });
});

describe("Hooks", () => {
  it("useEquipmentSetup gibt Fehler als Result zurück, ohne Session wird nichts geschrieben", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useEquipmentSetup(), { wrapper });
    failing = ["rad"];
    let result: unknown;
    await act(async () => {
      result = await view.result.current.save({ deviceId: null, device: DEVICE, parts: [] });
    });
    expect(result).toMatchObject({ ok: false, error: { message: "rad kaputt" } });
    await act(async () => {
      result = await view.result.current.makeDefault(null, "b");
    });
    expect(result).toMatchObject({ ok: true });

    log.length = 0;
    const anonymous = renderHook(() => useEquipmentSetup(), { wrapper: createHarness().wrapper });
    expect(await anonymous.result.current.makeDefault(null, "b")).toMatchObject({ ok: false });
    expect(log).toEqual([]);
  });

  it("useOwnIntervals lädt nach dem Schreiben neu", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useOwnIntervals(), { wrapper });
    await waitFor(() => expect(view.result.current.intervals).toHaveLength(1));
    await act(async () => {
      await view.result.current.create({ equipmentId: "e", task: "clean", basis: "km", value: 1 });
      await view.result.current.update("i1", { value: 2 });
      await view.result.current.remove("i1");
    });
    expect(log).toEqual(["intervalle", "interval i1", "weg i1"]);
    expect(loads).toBeGreaterThan(1);
    const anonymous = renderHook(() => useOwnIntervals(), { wrapper: createHarness().wrapper });
    expect(await anonymous.result.current.remove("i1")).toMatchObject({ ok: false });
  });

  it("Servicebuch und Teile-Liste laden nur mit Session", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const entries = renderHook(() => useOwnServiceLog(), { wrapper });
    await waitFor(() => expect(entries.result.current.entries).toHaveLength(1));
    const catalog = renderHook(() => useCatalogParts("chain"), { wrapper });
    await waitFor(() => expect(catalog.result.current.parts).toEqual([{ id: "kat-chain" }]));
    const none = renderHook(() => useCatalogParts(null), { wrapper });
    expect(none.result.current.parts).toEqual([]);
  });

  it("usePlaceholderParts: erst Eintrag, dann Verknüpfung", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => usePlaceholderParts(true), { wrapper });
    await waitFor(() => expect(log).toContain("platzhalter"));
    const part = (id: string) => ({ id, partType: "saddle", brand: "Demo", model: "Eins", variant: null }) as Equipment;
    let result: unknown;
    await act(async () => {
      result = await view.result.current.adopt([part("a"), part("b")]);
    });
    expect(result).toMatchObject({ ok: true });
    expect(log.filter((l) => l !== "platzhalter")).toEqual(["eintrag", "link a+b kat"]);
  });
});
