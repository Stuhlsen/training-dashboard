/* Tests: api/supabase/equipment-intervals.ts — Wartungsintervalle (Fahrplan 35 E1). */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient, type FakeCall } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const { createIntervals, deleteInterval, getIntervals, updateInterval } = await import("./equipment-intervals");

const ROW = {
  id: "i1",
  equipment_id: "e1",
  profile_id: "p1",
  task: "lubricate",
  task_label: null,
  basis: "km",
  value: 200,
  postponed_until: null,
  postponed_extra_km: null,
  postponed_at: null,
  source: "default",
  created_at: "a",
  updated_at: "b",
};

function capture(data: unknown, error: { message: string } | null = null) {
  const calls: FakeCall[] = [];
  fakeClient.handlers.equipment_intervals = (c) => {
    calls.push(c);
    return { data, error };
  };
  return calls;
}

describe("equipment-intervals", () => {
  it("liest die Intervalle eines Profils", async () => {
    const calls = capture([ROW]);
    const result = await getIntervals("p1");
    expect(calls[0].filters).toEqual([{ op: "eq", col: "profile_id", val: "p1" }]);
    expect(result.ok && result.intervals[0]).toMatchObject({
      id: "i1",
      equipmentId: "e1",
      task: "lubricate",
      basis: "km",
      value: 200,
      source: "default",
    });
  });

  it("legt mehrere Intervalle in einem Aufruf an", async () => {
    const calls = capture([ROW]);
    await createIntervals("p1", [{ equipmentId: "e1", task: "lubricate", basis: "km", value: 200 }]);
    expect(calls[0].payload).toEqual([
      expect.objectContaining({ profile_id: "p1", equipment_id: "e1", task: "lubricate", basis: "km", value: 200 }),
    ]);
  });

  // supabase-js füllt bei mehreren Zeilen fehlende Spalten mit null statt mit
  // dem Standardwert — die NOT-NULL-Spalte source ließe den Insert scheitern.
  it("schreibt in jeder Zeile dieselben Spalten, source fällt auf default", async () => {
    const calls = capture([ROW]);
    const base = { equipmentId: "e1", basis: "km" as const, value: 200 };
    await createIntervals("p1", [
      { ...base, task: "lubricate", source: "custom" },
      { ...base, task: "check_wear", taskLabel: "Messen" },
    ]);
    const rows = calls[0].payload as Array<Record<string, unknown>>;
    expect(rows.map((r) => [r.source, r.task_label])).toEqual([
      ["custom", null],
      ["default", "Messen"],
    ]);
    expect(Object.keys(rows[0]).sort()).toEqual(Object.keys(rows[1]).sort());
  });

  it("ohne Eingaben: kein Aufruf", async () => {
    const calls = capture([]);
    expect(await createIntervals("p1", [])).toEqual({ ok: true, intervals: [] });
    expect(calls).toHaveLength(0);
  });

  it("ändert nur übergebene Felder (Verschieben)", async () => {
    const calls = capture(ROW);
    await updateInterval("i1", { postponedUntil: "2027-01-05", postponedAt: "2026-12-29T10:00:00Z" });
    expect(calls[0].payload).toEqual({ postponed_until: "2027-01-05", postponed_at: "2026-12-29T10:00:00Z" });
  });

  it("löscht genau ein Intervall", async () => {
    const calls = capture(null);
    expect(await deleteInterval("i1")).toEqual({ ok: true, deletedId: "i1" });
    expect(calls[0].filters).toEqual([{ op: "eq", col: "id", val: "i1" }]);
  });

  it("meldet Fehler als Result", async () => {
    capture(null, { message: "kaputt" });
    const error = { ok: false, error: { code: "UNKNOWN", message: "kaputt" } };
    expect(await getIntervals("p1")).toEqual(error);
    expect(await createIntervals("p1", [{ equipmentId: "e1", task: "clean", basis: "days", value: 7 }])).toEqual(error);
    expect(await updateInterval("i1", { value: 3 })).toEqual(error);
    expect(await deleteInterval("i1")).toEqual(error);
  });
});
