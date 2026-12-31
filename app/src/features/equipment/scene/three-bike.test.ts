/* Tests: features/equipment/scene/three-bike.ts — reine three-Objekte, kein WebGL. */

// @vitest-environment node

import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { anchorOf, applyLooks, boxOf, bodyNameOf, focusView, fitDistance, type Palette } from "./three-bike";

const PALETTE: Palette = { due: "#ff0000", soon: "#ffff00", selected: "#0000ff" };

function model() {
  const root = new Group();
  const chain = new Group();
  chain.userData.name = "chain_loop";
  const links = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: "#808080" }));
  links.name = "chain_loop_1"; // Teilnetze tragen keinen eigenen Bauteilnamen
  chain.add(links);
  const frame = new Mesh(new BoxGeometry(), new MeshStandardMaterial({ color: "#808080" }));
  frame.userData.name = "frame_part";
  root.add(chain, frame);
  return { root, links, frame };
}

const colorOf = (mesh: Mesh) => (mesh.material as MeshStandardMaterial).color.getHexString();

describe("bodyNameOf", () => {
  it("findet das Bauteil auch von einem seiner Netze aus", () => {
    const { root, links, frame } = model();
    expect(bodyNameOf(links)).toBe("chain_loop");
    expect(bodyNameOf(frame)).toBe("frame_part");
    expect(bodyNameOf(root)).toBeNull();
  });
});

describe("applyLooks", () => {
  it("färbt das Fällige, dunkelt den Rest ab und kehrt sauber zurück", () => {
    const { root, links, frame } = model();
    applyLooks(root, { chain_loop: { tone: "due", opacity: 1 } }, PALETTE);
    expect(colorOf(links)).toBe("ff0000");
    const dimmed = colorOf(frame);
    expect(dimmed).not.toBe("808080");

    applyLooks(root, {}, PALETTE);
    expect(colorOf(links)).toBe(dimmed);
    expect(colorOf(frame)).toBe(dimmed);
  });

  it("macht durchsichtig, merkt sich das fürs Antippen und nimmt es zurück", () => {
    const { root, frame } = model();
    applyLooks(root, { frame_part: { tone: null, opacity: 0.1 } }, PALETTE);
    const material = frame.material as MeshStandardMaterial;
    expect([material.transparent, material.opacity, material.depthWrite]).toEqual([true, 0.1, false]);
    expect(frame.userData.isGhost).toBe(true);
    applyLooks(root, {}, PALETTE);
    expect([material.transparent, material.opacity, material.depthWrite, frame.userData.isGhost]).toEqual([false, 1, true, false]);
  });
});

describe("applyLooks bei geteiltem Material", () => {
  it("teilt kein Material zwischen Netzen", () => {
    const shared = new MeshStandardMaterial();
    const root = new Group();
    const a = new Mesh(new BoxGeometry(), shared);
    a.userData.name = "chain_loop";
    const b = new Mesh(new BoxGeometry(), shared);
    b.userData.name = "frame_part";
    root.add(a, b);
    applyLooks(root, { chain_loop: { tone: "due", opacity: 1 } }, PALETTE);
    expect(colorOf(a)).toBe("ff0000");
    expect(colorOf(b)).not.toBe("ff0000");
  });
});

describe("fitDistance", () => {
  const box = new Box3(new Vector3(-0.8, 0, -0.2), new Vector3(0.8, 1, 0.2));

  it("geht im Hochformat weiter weg als im Querformat", () => {
    const wide = fitDistance(box, new PerspectiveCamera(30, 2));
    const tall = fitDistance(box, new PerspectiveCamera(30, 0.6));
    expect(tall).toBeGreaterThan(wide);
    expect(wide).toBeGreaterThan(1);
  });
});

describe("anchorOf", () => {
  it("liefert einen Punkt auf dem Teil, nicht die leere Mitte", () => {
    const { root, links } = model();
    links.position.set(2, 0, 0);
    const anchor = anchorOf(root, ["chain_loop"]);
    expect(anchor).not.toBeNull();
    expect(Math.abs(anchor!.x - 2)).toBeCloseTo(0.5);
  });

  it("gibt null, wenn das Bauteil fehlt", () => {
    expect(anchorOf(model().root, ["gibt_es_nicht"])).toBeNull();
  });
});

describe("boxOf", () => {
  it("umschließt nur die genannten Bauteile", () => {
    const { root, links } = model();
    links.position.set(2, 0, 0);
    expect(boxOf(root, ["chain_loop"])!.getCenter(new Vector3()).x).toBeCloseTo(2);
    expect(boxOf(root, ["gibt_es_nicht"])).toBeNull();
  });
});

describe("focusView", () => {
  const camera = new PerspectiveCamera(30, 2);
  const tiny = (z: number) => new Box3().setFromCenterAndSize(new Vector3(0.5, 0.4, z), new Vector3(0.01, 0.01, 0.01));

  it("rückt nah heran, aber nie zu nah", () => {
    const { distance, target } = focusView(tiny(0), new Vector3(0, 0, 1), camera);
    expect(target.x).toBeCloseTo(0.5);
    expect(distance).toBeGreaterThanOrEqual(0.4);
    expect(distance).toBeLessThan(1);
  });

  it("schaut von der Seite, auf der das Teil sitzt", () => {
    expect(focusView(tiny(-0.08), new Vector3(0.2, 0.1, 1), camera).direction.z).toBeLessThan(0);
    expect(focusView(tiny(0.08), new Vector3(0.2, 0.1, 1), camera).direction.z).toBeGreaterThan(0);
    expect(focusView(tiny(0), new Vector3(0, 0, -1), camera).direction.z).toBeLessThan(0);
  });
});
