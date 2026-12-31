/* Tests: features/equipment/scene/bike-parts-map.ts — gegen die echte Modelldatei. */

// @vitest-environment node

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { PART_TYPES } from "../../../core/equipment-defaults.js";
import { BIKE_PARTS, HIDDEN_BY, partTypeOfBody } from "./bike-parts-map";

/** Knotennamen aus dem JSON-Teil der .glb-Datei. */
function modelBodies(): Set<string> {
  const file = readFileSync(new URL("../assets/bike-gravel.glb", import.meta.url));
  const json = JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString("utf8"));
  return new Set((json.nodes as Array<{ name: string }>).map((node) => node.name));
}

describe("Teile im 3D-Modell", () => {
  const listed = Object.values(BIKE_PARTS).flat();

  it("nennt nur Bauteile, die es im Modell gibt, und jedes nur einmal", () => {
    const bodies = modelBodies();
    expect(listed.filter((name) => !bodies.has(name))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("verdeckt nur Bauteile, die es im Modell gibt", () => {
    const bodies = modelBodies();
    const names = [...Object.keys(HIDDEN_BY), ...Object.values(HIDDEN_BY).flat()];
    expect(names.filter((name) => !bodies.has(name))).toEqual([]);
  });

  it("nennt nur bekannte Teile-Arten", () => {
    expect(Object.keys(BIKE_PARTS).filter((type) => !(PART_TYPES as readonly string[]).includes(type))).toEqual([]);
  });

  it("findet die Teile-Art zu einem Bauteil", () => {
    expect(partTypeOfBody("chain_loop")).toBe("chain");
    expect(partTypeOfBody("frame_part")).toBeNull();
  });
});
