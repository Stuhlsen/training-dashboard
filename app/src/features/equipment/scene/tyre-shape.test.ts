/* Tests: features/equipment/scene/tyre-shape.ts */

// @vitest-environment node

import { Box3, Group, Mesh, MeshStandardMaterial, TorusGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { applyTyreShapes } from "./tyre-shape";
import { tyreShapes } from "./tyre-spec";

const part = (partType: string, tireKind: "road" | "gravel" | null = null, tireWidthMm: number | null = null) => ({
  item: { partType, tireKind, tireWidthMm },
});

describe("tyreShapes", () => {
  it("lässt das Modell, wie es ist, solange nichts eingetragen ist", () => {
    expect(tyreShapes([part("tire_front"), part("saddle")])).toEqual({});
    expect(tyreShapes([part("tire_front", "gravel", 40)])).toEqual({});
  });

  it("nimmt übliche Breiten, wenn nur die Art dasteht", () => {
    expect(tyreShapes([part("tire_rear", "road")])).toEqual({ rear: { isSmooth: true, widthMm: 28 } });
    expect(tyreShapes([part("tire_front", "gravel", 45), part("tire_rear", null, 32)])).toEqual({
      front: { isSmooth: false, widthMm: 45 },
      rear: { isSmooth: false, widthMm: 32 },
    });
  });
});

function wheel() {
  const root = new Group();
  const tyre = new Mesh(new TorusGeometry(0.335, 0.021), new MeshStandardMaterial());
  tyre.userData.name = "tyre_rear";
  tyre.position.set(-0.434, 0.356, 0);
  root.add(tyre);
  return root;
}

const sizeOf = (root: Group) => new Box3().setFromObject(root).getSize(new Vector3());

describe("applyTyreShapes", () => {
  it("setzt einen glatten, schmalen Reifen an dieselbe Stelle", () => {
    const root = wheel();
    applyTyreShapes(root, { rear: { isSmooth: true, widthMm: 28 } });
    expect(root.children).toHaveLength(1);
    expect(root.children[0].userData.name).toBe("tyre_rear");
    expect(sizeOf(root).z).toBeCloseTo(0.028, 3);
    expect(new Box3().setFromObject(root).getCenter(new Vector3()).x).toBeCloseTo(-0.434, 3);
  });

  it("macht einen Stollenreifen nur breiter oder schmaler", () => {
    const root = wheel();
    const before = sizeOf(root);
    applyTyreShapes(root, { rear: { isSmooth: false, widthMm: 30 } });
    expect(sizeOf(root).z).toBeCloseTo(before.z * 0.75, 3);
    expect(sizeOf(root).x).toBeLessThan(before.x);
  });

  it("behält die Dichtmilch im glatten Reifen, damit nichts durchsticht", () => {
    const root = wheel();
    const sealant = new Mesh(new TorusGeometry(0.346, 0.0063), new MeshStandardMaterial());
    sealant.userData.name = "sealant_rear";
    sealant.position.copy(root.children[0].position);
    root.add(sealant);
    applyTyreShapes(root, { rear: { isSmooth: true, widthMm: 28 } });

    // Schlauch des glatten Reifens: Mittellinie bei 0,323 m, Halbmesser 14 mm.
    sealant.updateWorldMatrix(true, false);
    const position = sealant.geometry.getAttribute("position");
    const point = new Vector3();
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(sealant.matrixWorld);
      const radius = Math.hypot(point.x + 0.434, point.y - 0.356);
      expect(Math.hypot(radius - 0.323, point.z)).toBeLessThan(0.0135);
    }
  });

  it("verändert die geteilte Form aus dem Lader nicht", () => {
    const root = wheel();
    const shared = (root.children[0] as Mesh).geometry;
    const before = shared.getAttribute("position").getZ(5);
    applyTyreShapes(root, { rear: { isSmooth: false, widthMm: 30 } });
    expect(shared.getAttribute("position").getZ(5)).toBe(before);
  });
});
