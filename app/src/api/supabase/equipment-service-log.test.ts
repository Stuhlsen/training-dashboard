/* Tests: api/supabase/equipment-service-log.ts — Servicebuch (Fahrplan 35 E1). */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient, type FakeCall } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const { createServiceEntry, deleteServiceEntry, getServiceLog, updateServiceEntry, voidServiceEntry } = await import("./equipment-service-log");

const ITEM_ROW = {
  id: "s1",
  log_id: "l1",
  equipment_id: "alt",
  task: "replace",
  resets_interval_id: null,
  removed_to: "archive",
  installed_id: "neu",
};
const LOG_ROW = {
  id: "l1",
  profile_id: "p1",
  bike_id: "b1",
  serviced_on: "2026-12-20",
  odometer_km: null,
  entry_kind: "swap",
  workshop_name: null,
  cost_cents: 5990,
  note: null,
  origin: "self",
  voided_at: null,
  created_at: "a",
};

const INPUT = {
  bikeId: "b1",
  servicedOn: "2026-12-20",
  entryKind: "swap" as const,
  items: [{ equipmentId: "alt", task: "replace", removedTo: "archive" as const, installedId: "neu" }],
};

let logCalls: FakeCall[] = [];
let itemCalls: FakeCall[] = [];

beforeEach(() => {
  logCalls = [];
  itemCalls = [];
  fakeClient.handlers.equipment_service_log = (c) => {
    logCalls.push(c);
    return { data: c.terminal === "single" ? LOG_ROW : [{ ...LOG_ROW, equipment_service_items: [ITEM_ROW] }], error: null };
  };
  fakeClient.handlers.equipment_service_items = (c) => {
    itemCalls.push(c);
    return { data: [ITEM_ROW], error: null };
  };
});

describe("getServiceLog", () => {
  it("liest Vorgänge mit ihren Positionen, neueste zuerst", async () => {
    const result = await getServiceLog("p1");
    expect(logCalls[0].order).toEqual({ col: "serviced_on", ascending: false });
    expect(result.ok && result.entries[0]).toMatchObject({
      id: "l1",
      entryKind: "swap",
      costCents: 5990,
      items: [{ equipmentId: "alt", installedId: "neu", removedTo: "archive", task: "replace" }],
    });
  });
});

describe("createServiceEntry", () => {
  it("schreibt erst den Vorgang, dann die Positionen mit dessen ID", async () => {
    const result = await createServiceEntry("p1", INPUT);
    expect(logCalls[0].payload).toMatchObject({ profile_id: "p1", bike_id: "b1", entry_kind: "swap" });
    expect(itemCalls[0].payload).toEqual([
      {
        log_id: "l1",
        profile_id: "p1",
        equipment_id: "alt",
        task: "replace",
        resets_interval_id: null,
        removed_to: "archive",
        installed_id: "neu",
      },
    ]);
    expect(result.ok && result.entry.items).toHaveLength(1);
  });

  it("lehnt einen Vorgang ohne Positionen ab, ohne zu schreiben", async () => {
    const result = await createServiceEntry("p1", { ...INPUT, items: [] });
    expect(!result.ok && result.error.code).toBe("VALIDATION");
    expect(logCalls).toHaveLength(0);
  });

  it("scheitern die Positionen, wird der leere Vorgang wieder gelöscht", async () => {
    fakeClient.handlers.equipment_service_items = () => ({ data: null, error: { message: "kaputt" } });
    const result = await createServiceEntry("p1", INPUT);
    expect(result).toEqual({ ok: false, error: { code: "UNKNOWN", message: "kaputt" } });
    expect(logCalls[1]).toMatchObject({ method: "delete", filters: [{ op: "eq", col: "id", val: "l1" }] });
  });

  it("bleibt der leere Vorgang stehen, sagt die Meldung das", async () => {
    fakeClient.handlers.equipment_service_items = () => ({ data: null, error: { message: "kaputt" } });
    fakeClient.handlers.equipment_service_log = (c) =>
      c.method === "delete" ? { data: null, error: { message: "offline" } } : { data: LOG_ROW, error: null };
    const result = await createServiceEntry("p1", INPUT);
    expect(!result.ok && result.error.message).toMatch(/kaputt.*leerer Eintrag/);
  });
});

describe("voidServiceEntry", () => {
  it("storniert statt zu löschen", async () => {
    expect(await voidServiceEntry("l1", "2026-12-29T10:00:00Z")).toEqual({ ok: true, voidedId: "l1" });
    expect(logCalls[0]).toMatchObject({ method: "update", payload: { voided_at: "2026-12-29T10:00:00Z" } });
  });
});

describe("updateServiceEntry", () => {
  it("ändert nur die Angaben zum Vorgang, leere Texte werden null", async () => {
    const patch = { servicedOn: "2026-12-21", odometerKm: 1200, workshopName: "  ", costCents: 100, note: " neu " };
    expect(await updateServiceEntry("l1", patch)).toEqual({ ok: true, updatedId: "l1" });
    expect(logCalls[0]).toMatchObject({
      method: "update",
      payload: { serviced_on: "2026-12-21", odometer_km: 1200, workshop_name: null, cost_cents: 100, note: "neu" },
      filters: [{ op: "eq", col: "id", val: "l1" }],
    });
  });

  it("meldet Fehler", async () => {
    fakeClient.handlers.equipment_service_log = () => ({ data: null, error: { message: "RLS" } });
    const patch = { servicedOn: "2026-12-21", odometerKm: null, workshopName: null, costCents: null, note: null };
    expect(await updateServiceEntry("l1", patch)).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});

describe("deleteServiceEntry", () => {
  it("löscht den Vorgang (die Positionen gehen mit)", async () => {
    expect(await deleteServiceEntry("l1")).toEqual({ ok: true, deletedId: "l1" });
    expect(logCalls[0]).toMatchObject({ method: "delete", filters: [{ op: "eq", col: "id", val: "l1" }] });
    fakeClient.handlers.equipment_service_log = () => ({ data: null, error: { message: "RLS" } });
    expect(await deleteServiceEntry("l1")).toMatchObject({ ok: false });
  });
});
