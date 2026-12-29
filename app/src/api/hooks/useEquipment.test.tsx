/* Tests: api/hooks/useEquipment.ts — eigene Ausrüstung und die Rad-Sicht darauf. */

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Equipment, EquipmentInput } from "../supabase/equipment";

const item = (over: Partial<Equipment>) => ({ id: "x", name: "x", kind: "bike", bikeType: null, ...over }) as Equipment;

let stored: Equipment[] = [];
let loads = 0;
let created: Array<{ profileId: string; input: EquipmentInput }> = [];

vi.mock("../supabase/equipment", () => ({
  getEquipment: async () => {
    loads += 1;
    return { ok: true, equipment: [...stored] };
  },
  createEquipment: async (profileId: string, input: EquipmentInput) => {
    created.push({ profileId, input });
    const equipment = item({ id: "neu", ...input });
    stored = [...stored, equipment];
    return { ok: true, equipment };
  },
  updateEquipment: async () => ({ ok: false, error: { code: "UNKNOWN", message: "RLS" } }),
  deleteEquipment: async (id: string) => {
    stored = stored.filter((i) => i.id !== id).map((i) => (i.parentId === id ? { ...i, parentId: null } : i));
    return { ok: true, deletedId: id };
  },
  getBikesPublic: async () => ({ ok: true, bikes: [] }),
}));

const { createHarness } = await import("../../test/harness");
const { useOwnBikes, useOwnEquipment } = await import("./useEquipment");

beforeEach(() => {
  loads = 0;
  created = [];
  stored = [
    item({ id: "b1", kind: "bike", bikeType: "gravel" }),
    item({ id: "p1", kind: "part", parentId: "b1" }),
    item({ id: "s1", kind: "shoe" }),
  ];
});

describe("useOwnBikes", () => {
  it("zeigt nur Räder, keine Teile oder Schuhe", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useOwnBikes(), { wrapper });
    await waitFor(() => expect(view.result.current.bikes.map((b) => b.id)).toEqual(["b1"]));
  });

  it("legt immer ein Rad an und zeigt es sofort", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useOwnBikes(), { wrapper });
    await waitFor(() => expect(view.result.current.bikes).toHaveLength(1));
    await act(async () => {
      await view.result.current.create({ name: "Neu", bikeType: "road" });
    });
    expect(created).toEqual([{ profileId: "p", input: { kind: "bike", name: "Neu", bikeType: "road" } }]);
    await waitFor(() => expect(view.result.current.bikes.map((b) => b.id)).toEqual(["b1", "neu"]));
  });

  it("gibt Schreibfehler als Result zurück", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useOwnBikes(), { wrapper });
    await waitFor(() => expect(view.result.current.bikes).toHaveLength(1));
    let result: unknown;
    await act(async () => {
      result = await view.result.current.update("b1", { name: "y" });
    });
    expect(result).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});

describe("useOwnEquipment", () => {
  it("lädt nach dem Löschen neu, damit Teile als Lagerteile erscheinen", async () => {
    const { wrapper } = createHarness({ userId: "p" });
    const view = renderHook(() => useOwnEquipment(), { wrapper });
    await waitFor(() => expect(view.result.current.equipment).toHaveLength(3));
    await act(async () => {
      await view.result.current.remove("b1");
    });
    await waitFor(() => expect(view.result.current.equipment.find((i) => i.id === "p1")?.parentId).toBeNull());
    expect(loads).toBeGreaterThan(1);
  });

  it("ohne Session: leer, Schreiben meldet einen Fehler", async () => {
    const { wrapper } = createHarness({ userId: null });
    const view = renderHook(() => useOwnEquipment(), { wrapper });
    await waitFor(() => expect(view.result.current.isLoading).toBe(false));
    expect(view.result.current.equipment).toEqual([]);
    expect(await view.result.current.create({ kind: "bike", name: "x" })).toMatchObject({ ok: false });
    expect(created).toEqual([]);
  });
});
