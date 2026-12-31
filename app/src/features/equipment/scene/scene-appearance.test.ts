/* Tests: features/equipment/scene/scene-appearance.ts (Fahrplan 37, V3). */

import { describe, expect, it } from "vitest";
import { sceneAppearance, statusByPartType, urgentPartTypes } from "./scene-appearance";

const part = (partType: string | null, status: "due" | "soon" | "ok" | "unknown") => ({ item: { partType }, status });

describe("statusByPartType", () => {
  it("nimmt je Teile-Art den dringendsten Stand", () => {
    const parts = [part("chain", "ok"), part("chain", "due"), part("chain", "soon"), part("saddle", "unknown"), part(null, "due")];
    expect(statusByPartType(parts)).toEqual({ chain: "due", saddle: "unknown" });
  });
});

describe("sceneAppearance", () => {
  it("färbt fällige und baldige Teile, der Rest bleibt wie er ist", () => {
    const look = sceneAppearance({ chain: "due", tire_rear: "soon", saddle: "ok" }, null);
    expect(look.chain_loop).toBe("due");
    expect(look.tyre_rear).toBe("soon");
    expect(look.saddle).toBeUndefined();
    expect(look.frame_part).toBeUndefined();
  });

  it("zeigt die Auswahl nur dort in Akzentfarbe, wo nichts drängt", () => {
    expect(sceneAppearance({ cassette: "ok" }, "cassette").cassette).toBe("selected");
    expect(sceneAppearance({ chain: "due" }, "chain").chain_loop).toBe("due");
    expect(sceneAppearance({}, "chainrings")).toMatchObject({ chainring_big: "selected", chainring_small: "selected" });
    expect(sceneAppearance({}, "custom")).toEqual({});
  });
});

describe("urgentPartTypes", () => {
  it("nennt fällige vor baldigen, auch ohne eigene Form im Modell", () => {
    expect(urgentPartTypes({ tire_rear: "soon", custom: "due", chain: "due", saddle: "ok" })).toEqual([
      ["custom", "due"],
      ["chain", "due"],
      ["tire_rear", "soon"],
    ]);
  });
});
