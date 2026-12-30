/* Tests: api/supabase/ride-equipment.ts — Fahrten von Hand zuordnen (Fahrplan 35 E6). */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient, type FakeCall } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();
let isLoggedIn = true;

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => (isLoggedIn ? fakeClient : null),
  isSupabaseConfigured: true,
}));

const { clearRideEquipment, getRideEquipment, setRideEquipment } = await import("./ride-equipment");

function capture(respond: (call: FakeCall) => unknown, error: { message: string } | null = null) {
  const calls: FakeCall[] = [];
  fakeClient.handlers.ride_equipment = (call) => {
    calls.push(call);
    return { data: respond(call), error };
  };
  return calls;
}

describe("ride-equipment", () => {
  it("liest die Zuordnungen eines Profils als Fahrt → Gerät", async () => {
    const calls = capture(() => [{ ride_key: "i1", equipment_id: "b2" }]);
    expect(await getRideEquipment("p1")).toEqual({ ok: true, overrides: { i1: "b2" } });
    expect(calls[0].filters).toEqual([{ op: "eq", col: "profile_id", val: "p1" }]);
  });

  // Die Datenbank liefert höchstens 1000 Zeilen je Abfrage.
  it("lädt mehr als eine Seite", async () => {
    const page = Array.from({ length: 1000 }, (_, i) => ({ ride_key: `i${i}`, equipment_id: "b2" }));
    const calls = capture((call) => (call.range?.from === 0 ? page : [{ ride_key: "letzte", equipment_id: "b3" }]));
    const result = await getRideEquipment("p1");
    expect(result.ok && Object.keys(result.overrides)).toHaveLength(1001);
    expect(calls.map((call) => call.range)).toEqual([
      { from: 0, to: 999 },
      { from: 1000, to: 1999 },
    ]);
  });

  it("schreibt je Fahrt höchstens eine Zeile", async () => {
    const calls = capture(() => null);
    expect(await setRideEquipment("p1", "i1", "b2")).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      method: "upsert",
      payload: { profile_id: "p1", ride_key: "i1", equipment_id: "b2" },
      upsertOpts: { onConflict: "profile_id,ride_key" },
    });
  });

  it("löscht nur die Zuordnung dieser Fahrt", async () => {
    const calls = capture(() => null);
    expect(await clearRideEquipment("p1", "i1")).toEqual({ ok: true });
    expect(calls[0]).toMatchObject({
      method: "delete",
      filters: [
        { op: "eq", col: "profile_id", val: "p1" },
        { op: "eq", col: "ride_key", val: "i1" },
      ],
    });
  });

  it("gibt Fehler als Result zurück", async () => {
    capture(() => null, { message: "RLS" });
    const failed = { ok: false, error: { code: "UNKNOWN", message: "RLS" } };
    expect(await getRideEquipment("p1")).toEqual(failed);
    expect(await setRideEquipment("p1", "i1", "b2")).toEqual(failed);
    expect(await clearRideEquipment("p1", "i1")).toEqual(failed);
  });

  it("ohne Session: schreibt nichts", async () => {
    isLoggedIn = false;
    const calls = capture(() => null);
    expect(await setRideEquipment("p1", "i1", "b2")).toMatchObject({ ok: false });
    expect(await clearRideEquipment("p1", "i1")).toMatchObject({ ok: false });
    expect(calls).toHaveLength(0);
    isLoggedIn = true;
  });
});
