/* Tests: api/supabase/part-catalog.ts — gemeinsame Teile-Liste (Fahrplan 35 E1, V1b). */

import { describe, expect, it, vi } from "vitest";
import { createFakeSupabaseClient } from "../../test/fake-supabase-client";

const fakeClient = createFakeSupabaseClient();

vi.mock("./client", () => ({
  supabase: fakeClient,
  getAuthedClient: async () => fakeClient,
  isSupabaseConfigured: true,
}));

const { getCatalogParts } = await import("./part-catalog");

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
