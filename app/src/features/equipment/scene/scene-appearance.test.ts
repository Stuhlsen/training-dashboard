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
    expect(look.chain_loop).toEqual({ tone: "due", opacity: 1 });
    expect(look.tyre_rear).toEqual({ tone: "soon", opacity: 1 });
    expect(look.saddle).toBeUndefined();
    expect(look.frame_part).toBeUndefined();
  });

  it("zeigt die Auswahl nur dort in Akzentfarbe, wo nichts drängt", () => {
    expect(sceneAppearance({ cassette: "ok" }, "cassette").cassette.tone).toBe("selected");
    expect(sceneAppearance({ chain: "due" }, "chain").chain_loop.tone).toBe("due");
    expect(sceneAppearance({}, "custom")).toEqual({});
  });

  it("lässt durchscheinen, was die Auswahl verdeckt", () => {
    const look = sceneAppearance({}, "headset");
    expect(look.headset_upper).toEqual({ tone: "selected", opacity: 1 });
    expect(look.frame_part.tone).toBeNull();
    expect(look.frame_part.opacity).toBeLessThan(0.2);
  });

  it("macht ein gewähltes Teil, das selbst verdeckt, nur halb durchsichtig", () => {
    const look = sceneAppearance({}, "bottom_bracket");
    expect(look.bb_bearing_right.tone).toBe("selected");
    expect(look.bb_bearing_right.opacity).toBeGreaterThan(0.2);
    expect(look.bb_bearing_right.opacity).toBeLessThan(1);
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
