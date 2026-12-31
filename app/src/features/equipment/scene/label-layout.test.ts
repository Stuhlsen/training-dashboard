/* Tests: features/equipment/scene/label-layout.ts */

// @vitest-environment node

import { describe, expect, it } from "vitest";
import { stackLabels } from "./label-layout";

const at = (x: number, y: number) => ({ x, y, width: 100, height: 24 });

describe("stackLabels", () => {
  it("lässt Schilder stehen, die sich nicht stören", () => {
    expect(stackLabels([at(0, 100), at(300, 100)])).toEqual([100, 100]);
  });

  it("schiebt ein überlappendes Schild nach oben, das untere bleibt", () => {
    const [upper, lower] = stackLabels([at(10, 100), at(40, 110)]);
    expect(lower).toBe(110);
    expect(upper).toBeLessThanOrEqual(110 - 24);
  });

  it("stapelt auch drei übereinander ohne Überlappung", () => {
    const tops = stackLabels([at(0, 100), at(0, 100), at(0, 100)]).sort((a, b) => a - b);
    expect(tops[1] - tops[0]).toBeGreaterThanOrEqual(24);
    expect(tops[2] - tops[1]).toBeGreaterThanOrEqual(24);
  });
});
