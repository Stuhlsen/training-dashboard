/* Tests: api/hooks/useServiceBook.ts — Eintragen, Rückgängig und Stornieren über mehrere Tabellen. */

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EquipmentInput, PartInput } from "../supabase/equipment";
import type { IntervalInput } from "../supabase/equipment-intervals";
import type { ServiceEntryInput } from "../supabase/equipment-service-log";

const log: string[] = [];
let failing: string[] = [];
let sentEntry: ServiceEntryInput | null = null;
let sentIntervals: IntervalInput[] = [];
let count = 0;

const answer = <T extends object>(name: string, value: T) => {
  log.push(name);
  return failing.includes(name)
    ? { ok: false as const, error: { code: "UNKNOWN" as const, message: `${name} kaputt` } }
    : { ok: true as const, ...value };
};

vi.mock("../supabase/equipment", () => ({
  createParts: async (_: string, inputs: PartInput[]) => {
    count += 1;
    return answer(`teil ${inputs[0].name}`, { parts: [{ ...inputs[0], id: `neu${count}` }] });
  },
  updateEquipment: async (id: string, input: Partial<EquipmentInput>) =>
    answer(`${id} → ${input.parentId}/${input.retiredAt}`, { equipment: { id } }),
  deleteEquipment: async (id: string) => answer(`delete ${id}`, { deletedId: id }),
}));
vi.mock("../supabase/equipment-intervals", () => ({
  createIntervals: async (_: string, inputs: IntervalInput[]) => {
    sentIntervals = inputs;
    return answer("intervalle", { intervals: [] });
  },
}));
vi.mock("../supabase/equipment-service-log", () => ({
  createServiceEntry: async (_: string, input: ServiceEntryInput) => {
    sentEntry = input;
    return answer("eintrag", { entry: { id: "e1" } });
  },
  deleteServiceEntry: async (id: string) => answer(`eintrag weg ${id}`, { deletedId: id }),
  voidServiceEntry: async (id: string) => answer(`storno ${id}`, { voidedId: id }),
  updateServiceEntry: async (id: string) => answer(`ändern ${id}`, { updatedId: id }),
}));

const { createHarness } = await import("../../test/harness");
const { cancelService, saveService, undoService, useServiceBook } = await import("./useServiceBook");

const ON_BIKE = { parentId: "b", retiredAt: null };
const IN_STOCK = { parentId: null, retiredAt: null };
const move = { partId: "alt", from: ON_BIKE, to: IN_STOCK };
const newPart = { parentId: "b", partType: "chain", name: "Kette", installedAt: "2026-12-29", startKm: 0 };
const DRAFT = {
  entry: { bikeId: "b", servicedOn: "2026-12-29", entryKind: "swap" as const },
  items: [{ equipmentId: "x", task: "clean" }],
  swaps: [
    {
      oldId: "alt",
      removedTo: "stock" as const,
      installed: { part: newPart, intervals: [{ task: "lubricate", basis: "km" as const, value: 200 }] },
    },
    { oldId: null, removedTo: null, installed: { existingId: "lager" } },
  ],
  moves: [move],
};

beforeEach(() => {
  log.length = 0;
  failing = [];
  sentEntry = null;
  sentIntervals = [];
  count = 0;
});

describe("saveService", () => {
  it("legt neue Teile an, hängt um und schreibt dann den Eintrag", async () => {
    const receipt = await saveService("p", DRAFT);
    expect(log).toEqual(["teil Kette", "intervalle", "alt → null/null", "eintrag"]);
    expect(sentIntervals).toEqual([{ task: "lubricate", basis: "km", value: 200, equipmentId: "neu1" }]);
    expect(sentEntry?.items).toEqual([
      { equipmentId: "x", task: "clean" },
      { equipmentId: "alt", task: "replace", removedTo: "stock", installedId: "neu1" },
      { equipmentId: null, task: "replace", removedTo: null, installedId: "lager" },
    ]);
    expect(receipt).toEqual({ entryId: "e1", createdIds: ["neu1"], moves: [move] });
  });

  it("scheitert der Eintrag, ist danach alles wie vorher", async () => {
    failing = ["eintrag"];
    await expect(saveService("p", DRAFT)).rejects.toThrow("eintrag kaputt");
    expect(log.slice(-2)).toEqual(["alt → b/null", "delete neu1"]);
  });

  it("scheitert das Umhängen, wird nur zurückgedreht, was schon passiert ist", async () => {
    failing = ["alt → null/null"];
    await expect(saveService("p", DRAFT)).rejects.toThrow("alt → null/null kaputt");
    expect(log.slice(-2)).toEqual(["alt → null/null", "delete neu1"]);
  });

  it("klappt auch das Zurückdrehen nicht, sagt die Meldung das", async () => {
    failing = ["eintrag", "delete neu1"];
    await expect(saveService("p", DRAFT)).rejects.toThrow(/eintrag kaputt.*Liste prüfen/);
  });
});

describe("undoService", () => {
  const receipt = { entryId: "e1", createdIds: ["neu1"], moves: [move] };

  it("löscht erst den Eintrag, hängt zurück und löscht die neuen Teile", async () => {
    await undoService(receipt);
    expect(log).toEqual(["eintrag weg e1", "alt → b/null", "delete neu1"]);
  });

  it("lässt sich der Eintrag nicht löschen, bleibt alles stehen", async () => {
    failing = ["eintrag weg e1"];
    await expect(undoService(receipt)).rejects.toThrow("eintrag weg e1 kaputt");
    expect(log).toEqual(["eintrag weg e1"]);
  });

  it("bleibt danach etwas hängen, wird es gemeldet", async () => {
    failing = ["alt → b/null"];
    await expect(undoService(receipt)).rejects.toThrow(/Liste prüfen/);
  });
});

describe("cancelService", () => {
  it("hängt die Teile zurück und storniert", async () => {
    await cancelService("e1", [move], "2026-12-29T10:00:00Z");
    expect(log).toEqual(["alt → null/null", "storno e1"]);
  });

  it("scheitert das Stornieren, bleiben die Teile, wo sie waren", async () => {
    failing = ["storno e1"];
    await expect(cancelService("e1", [move], "2026-12-29T10:00:00Z")).rejects.toThrow("storno e1 kaputt");
    expect(log.at(-1)).toBe("alt → b/null");
  });
});

describe("useServiceBook", () => {
  it("gibt den Beleg zurück und lädt Ausrüstung, Plan und Servicebuch neu", async () => {
    const { wrapper, queryClient } = createHarness({ userId: "p" });
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    const view = renderHook(() => useServiceBook(), { wrapper });
    let result: Awaited<ReturnType<typeof view.result.current.save>> | undefined;
    await waitFor(async () => {
      await act(async () => {
        result = await view.result.current.save(DRAFT);
      });
      expect(result).toMatchObject({ ok: true, receipt: { entryId: "e1" } });
    });
    const keys = invalidate.mock.calls.map(([filter]) => (filter?.queryKey as string[])[0]);
    expect(new Set(keys)).toEqual(new Set(["equipment", "equipment-intervals", "equipment-service-log"]));
  });

  it("meldet Fehler als Result, auch ohne Anmeldung", async () => {
    const anonymous = createHarness({ userId: null });
    const { result } = renderHook(() => useServiceBook(), { wrapper: anonymous.wrapper });
    expect(await result.current.save(DRAFT)).toMatchObject({ ok: false });
    expect(await result.current.undo({ entryId: "e", createdIds: [], moves: [] })).toMatchObject({ ok: false });
    expect(await result.current.cancel("e", [])).toMatchObject({ ok: false });
    const patch = { servicedOn: "2026-12-29", odometerKm: null, workshopName: null, costCents: null, note: null };
    expect(await result.current.update("e", patch)).toMatchObject({ ok: false });
    expect(log).toEqual([]);
  });
});
