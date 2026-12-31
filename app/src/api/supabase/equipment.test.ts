/* Tests: api/supabase/equipment.ts — Ausrüstung lesen/schreiben (Fahrplan 35 E1). */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient, type FakeCall } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const {
  createEquipment,
  createParts,
  deleteEquipment,
  getBikesPublic,
  getEquipment,
  getPlaceholderParts,
  linkToCatalog,
  moveParts,
  updateEquipment,
} = await import("./equipment");

const ROW = {
  id: "e1",
  profile_id: "p1",
  kind: "part",
  parent_id: "b1",
  name: "Kette",
  brand: "Demo",
  model: "K11",
  variant: "11-fach",
  catalog_id: null,
  bike_type: null,
  crank_length_mm: null,
  chain_care: null,
  tire_setup: null,
  shifting: null,
  notes: null,
  is_default: false,
  trainer_type: null,
  mounted_bike_id: null,
  part_type: "chain",
  installed_at: "2026-10-01",
  start_km: 120,
  shoe_category: null,
  active_from: null,
  retired_at: null,
  created_at: "2026-10-01T00:00:00Z",
  updated_at: "2026-10-01T00:00:00Z",
};

function capture(data: unknown, error: { message: string } | null = null) {
  const calls: FakeCall[] = [];
  fakeClient.handlers.equipment = (c) => {
    calls.push(c);
    return { data, error };
  };
  return calls;
}

describe("getEquipment", () => {
  it("liest alle Arten eines Profils und mappt auf camelCase", async () => {
    const calls = capture([ROW]);
    const result = await getEquipment("p1");
    expect(calls[0].filters).toEqual([{ op: "eq", col: "profile_id", val: "p1" }]);
    expect(result.ok && result.equipment[0]).toMatchObject({
      id: "e1",
      kind: "part",
      parentId: "b1",
      partType: "chain",
      brand: "Demo",
      model: "K11",
      variant: "11-fach",
      catalogId: null,
      startKm: 120,
      installedAt: "2026-10-01",
    });
  });

  it("ohne Profil: leere Liste ohne Abfrage", async () => {
    const calls = capture([]);
    expect(await getEquipment("")).toEqual({ ok: true, equipment: [] });
    expect(calls).toHaveLength(0);
  });

  it("meldet einen DB-Fehler als Result", async () => {
    capture(null, { message: "kaputt" });
    expect(await getEquipment("p1")).toEqual({ ok: false, error: { code: "UNKNOWN", message: "kaputt" } });
  });
});

describe("createEquipment / updateEquipment / deleteEquipment", () => {
  it("schreibt nur gesetzte Felder, Texte getrimmt, leer wird null", async () => {
    const calls = capture(ROW);
    await createEquipment("p1", { kind: "bike", name: " Rad ", bikeType: "gravel", notes: "  " });
    expect(calls[0].method).toBe("insert");
    expect(calls[0].payload).toEqual({
      profile_id: "p1",
      kind: "bike",
      name: "Rad",
      bike_type: "gravel",
      notes: null,
    });
  });

  it("ändert nur die übergebenen Felder", async () => {
    const calls = capture(ROW);
    await updateEquipment("e1", { retiredAt: "2026-12-29", parentId: null });
    expect(calls[0].method).toBe("update");
    expect(calls[0].payload).toEqual({ retired_at: "2026-12-29", parent_id: null });
    expect(calls[0].filters).toEqual([{ op: "eq", col: "id", val: "e1" }]);
  });

  it("löscht genau eine Zeile", async () => {
    const calls = capture(null);
    expect(await deleteEquipment("e1")).toEqual({ ok: true, deletedId: "e1" });
    expect(calls[0].filters).toEqual([{ op: "eq", col: "id", val: "e1" }]);
  });

  it("meldet Schreibfehler als Result", async () => {
    capture(null, { message: "RLS" });
    const error = { ok: false, error: { code: "UNKNOWN", message: "RLS" } };
    expect(await createEquipment("p1", { kind: "bike", name: "x" })).toEqual(error);
    expect(await updateEquipment("e1", { name: "x" })).toEqual(error);
    expect(await deleteEquipment("e1")).toEqual(error);
  });
});

describe("getBikesPublic", () => {
  it("liest nur die öffentliche Sicht, ohne Notizen", async () => {
    let select = "";
    fakeClient.handlers.equipment_public = (c) => {
      select = c.select ?? "";
      return {
        data: [
          { id: "b1", profile_id: "p1", name: "Rad", bike_type: null, crank_length_mm: 170, created_at: "a", updated_at: "b" },
        ],
        error: null,
      };
    };
    const result = await getBikesPublic("p1");
    expect(select).not.toContain("notes");
    expect(result).toEqual({
      ok: true,
      bikes: [{ id: "b1", profileId: "p1", name: "Rad", bikeType: "road", crankLengthMm: 170, createdAt: "a", updatedAt: "b" }],
    });
  });
});

describe("createParts", () => {
  const PART = { parentId: "b1", partType: "chain", name: "Kette", installedAt: "2026-10-01", startKm: 120 };

  // supabase-js schreibt sonst null in Spalten, die nur manche Zeilen haben.
  it("legt alle Teile in einem Aufruf an, jede Zeile mit denselben Spalten", async () => {
    const calls = capture([ROW]);
    const result = await createParts("p1", [PART, { ...PART, partType: "saddle", name: "Sattel", brand: " Demo " }]);
    const rows = calls[0].payload as Array<Record<string, unknown>>;
    expect(calls).toHaveLength(1);
    expect(rows[0]).toEqual({
      profile_id: "p1",
      kind: "part",
      parent_id: "b1",
      part_type: "chain",
      name: "Kette",
      brand: null,
      model: null,
      variant: null,
      catalog_id: null,
      installed_at: "2026-10-01",
      start_km: 120,
      tire_kind: null,
      tire_width_mm: null,
    });
    expect(rows[1].brand).toBe("Demo");
    expect(Object.keys(rows[1])).toEqual(Object.keys(rows[0]));
    expect(result.ok && result.parts.map((p) => p.partType)).toEqual(["chain"]);
  });

  it("ohne Teile kein Aufruf, Fehler als Result", async () => {
    const calls = capture([]);
    expect(await createParts("p1", [])).toEqual({ ok: true, parts: [] });
    expect(calls).toHaveLength(0);
    capture(null, { message: "RLS" });
    expect(await createParts("p1", [PART])).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});

describe("Reifenfelder", () => {
  it("schreibt Art und Breite beim Anlegen eines Reifens", async () => {
    const calls = capture([ROW]);
    await createParts("p1", [{ parentId: "b1", partType: "tire_rear", name: "Reifen hinten", installedAt: null, startKm: 0, tireKind: "road", tireWidthMm: 28 }]);
    expect(calls[0].payload).toMatchObject([{ tire_kind: "road", tire_width_mm: 28 }]);
  });
});

describe("moveParts", () => {
  it("setzt Einbaudatum und Start-km mehrerer Teile", async () => {
    const calls = capture([]);
    expect(await moveParts(["e1", "e2"], { installedAt: "2026-01-01", startKm: 7 })).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      method: "update",
      payload: { installed_at: "2026-01-01", start_km: 7 },
      filters: [{ op: "in", col: "id", val: ["e1", "e2"] }],
    });
    capture(null, { message: "RLS" });
    expect(await moveParts(["e1"], { installedAt: null, startKm: 0 })).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});

describe("Platzhalter (Admin)", () => {
  it("liest nur Teile mit Marke und Modell, die nicht in der Liste stehen", async () => {
    const calls = capture([ROW, { ...ROW, id: "e2", brand: null }, { ...ROW, id: "e3", part_type: "custom" }]);
    const result = await getPlaceholderParts();
    expect(calls[0].filters).toEqual([
      { op: "eq", col: "kind", val: "part" },
      { op: "is", col: "catalog_id", val: null },
    ]);
    expect(result.ok && result.parts.map((p) => p.id)).toEqual(["e1"]);
  });

  it("verknüpft mehrere Teile mit einem Eintrag", async () => {
    const calls = capture([{ id: "e1" }, { id: "e2" }]);
    expect(await linkToCatalog(["e1", "e2"], "c1")).toEqual({ ok: true, linked: 2 });
    expect(calls[0]).toMatchObject({
      method: "update",
      payload: { catalog_id: "c1" },
      filters: [{ op: "in", col: "id", val: ["e1", "e2"] }],
    });
  });

  it("meldet, wenn nichts verknüpft wurde oder die Datenbank ablehnt", async () => {
    capture([]);
    expect(await linkToCatalog(["e1"], "c1")).toMatchObject({ ok: false });
    capture(null, { message: "RLS" });
    expect(await linkToCatalog(["e1"], "c1")).toMatchObject({ ok: false, error: { message: "RLS" } });
    expect(await getPlaceholderParts()).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});
