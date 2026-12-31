/* Tests: features/equipment/scene/PartLabels.tsx */

import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { LabelOverlay, type PartLabel } from "./PartLabels";

const invalidate = vi.hoisted(() => vi.fn());
vi.mock("@react-three/fiber", () => ({ invalidate, useFrame: vi.fn(), useThree: vi.fn() }));

const LABELS: PartLabel[] = [{ partType: "chain", status: "due", text: "Kette · fällig" }];

describe("LabelOverlay", () => {
  // Beim ersten Laden ist die Seite kurz versteckt. Die Schilder kommen danach
  // zurück, und die Szene zeichnet von selbst kein neues Bild.
  it("fordert ein Bild an, sobald ein Schild in der Seite hängt", () => {
    const elements = { current: new Map<string, HTMLElement>() };
    render(<LabelOverlay labels={LABELS} elements={elements} onSelect={() => {}} />);

    expect(elements.current.has("chain")).toBe(true);
    expect(invalidate).toHaveBeenCalled();
  });
});
