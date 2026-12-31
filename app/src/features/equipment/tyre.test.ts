/* Tests: features/equipment/tyre.ts (Fahrplan 37). */

import { describe, expect, it } from "vitest";
import { isTyre, tyreError, tyreFields } from "./tyre";

describe("Reifenart und Breite", () => {
  it("gilt nur für die beiden Reifen", () => {
    expect(["tire_front", "tire_rear", "saddle", "sealant"].map(isTyre)).toEqual([true, true, false, false]);
  });

  it("macht aus der Auswahl die Felder zum Speichern, leer heißt null", () => {
    expect(tyreFields("tire_rear", { tireKind: "road", tireWidth: " 28 " })).toEqual({ tireKind: "road", tireWidthMm: 28 });
    expect(tyreFields("tire_front", { tireKind: "", tireWidth: "" })).toEqual({ tireKind: null, tireWidthMm: null });
  });

  it("gibt anderen Teilen keine Reifen-Felder", () => {
    expect(tyreFields("saddle", { tireKind: "road", tireWidth: "28" })).toEqual({});
  });

  it("nimmt nur ganze Millimeter zwischen 18 und 70", () => {
    for (const ok of ["", "18", "45", "70"]) expect(tyreError("tire_rear", ok)).toBe(false);
    for (const bad of ["17", "71", "28,5", "breit"]) expect(tyreError("tire_rear", bad)).toMatch(/Breite/);
    expect(tyreError("saddle", "breit")).toBe(false);
  });
});
