/* Tests: api/supabase/part-catalog.ts — gemeinsame Teile-Liste (Fahrplan 35 E1, V1b). */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const { ensureCatalogPart, getCatalogParts } = await import("./part-catalog");

describe("getCatalogParts", () => {
  it("liest die Einträge einer Teile-Art und mappt sie", async () => {
    let filters: unknown[] = [];
    fakeClient.handlers.part_catalog = (c) => {
      filters = c.filters;
      return {
        data: [
          {
            id: "c1",
            part_type: "tire_front",
            brand: "Demo",
            model: "Gravel",
            variant: "40-622",
            specs: { width_mm: 40 },
            model_key: null,
          },
        ],
        error: null,
      };
    };
    const result = await getCatalogParts("tire_front");
    expect(filters).toEqual([{ op: "eq", col: "part_type", val: "tire_front" }]);
    expect(result).toEqual({
      ok: true,
      parts: [
        {
          id: "c1",
          partType: "tire_front",
          brand: "Demo",
          model: "Gravel",
          variant: "40-622",
          specs: { width_mm: 40 },
          modelKey: null,
        },
      ],
    });
  });

  it("meldet einen DB-Fehler als Result", async () => {
    fakeClient.handlers.part_catalog = () => ({ data: null, error: { message: "kaputt" } });
    expect(await getCatalogParts("chain")).toEqual({ ok: false, error: { code: "UNKNOWN", message: "kaputt" } });
  });
});

describe("ensureCatalogPart", () => {
  const ROW = { id: "c1", part_type: "saddle", brand: "Demo", model: "Eins", variant: "", specs: {}, model_key: null };
  const PART = { partType: "saddle", brand: " demo ", model: "EINS", variant: null };

  it("nimmt den vorhandenen Eintrag, groß/klein egal", async () => {
    const methods: Array<string | undefined> = [];
    fakeClient.handlers.part_catalog = (c) => {
      methods.push(c.method);
      return { data: [ROW], error: null };
    };
    expect(await ensureCatalogPart(PART)).toMatchObject({ ok: true, part: { id: "c1" } });
    expect(methods).toEqual([undefined]);
  });

  it("legt einen neuen Eintrag an", async () => {
    let payload: unknown;
    fakeClient.handlers.part_catalog = (c) => {
      if (c.method !== "insert") return { data: [ROW], error: null };
      payload = c.payload;
      return { data: { ...ROW, id: "c2" }, error: null };
    };
    expect(await ensureCatalogPart({ ...PART, variant: " 145 mm " })).toMatchObject({ ok: true, part: { id: "c2" } });
    expect(payload).toEqual({ part_type: "saddle", brand: "demo", model: "EINS", variant: "145 mm" });
  });

  it("meldet Fehler beim Lesen und beim Schreiben", async () => {
    fakeClient.handlers.part_catalog = () => ({ data: null, error: { message: "kaputt" } });
    expect(await ensureCatalogPart(PART)).toMatchObject({ ok: false });
    fakeClient.handlers.part_catalog = (c) =>
      c.method === "insert" ? { data: null, error: { message: "RLS" } } : { data: [], error: null };
    expect(await ensureCatalogPart(PART)).toMatchObject({ ok: false, error: { message: "RLS" } });
  });
});
