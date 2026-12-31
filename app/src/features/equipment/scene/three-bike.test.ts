/* Tests: features/equipment/scene/three-bike.ts — reine three-Objekte, kein WebGL. */

// @vitest-environment node

import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PerspectiveCamera, Box3, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { anchorOf, applyTones, bodyNameOf, fitDistance, type Palette } from "./three-bike";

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

describe("applyTones", () => {
  it("färbt das Fällige, dunkelt den Rest ab und kehrt sauber zurück", () => {
    const { root, links, frame } = model();
    applyTones(root, { chain_loop: "due" }, PALETTE);
    expect(colorOf(links)).toBe("ff0000");
    const dimmed = colorOf(frame);
    expect(dimmed).not.toBe("808080");

    applyTones(root, {}, PALETTE);
    expect(colorOf(links)).toBe(dimmed);
    expect(colorOf(frame)).toBe(dimmed);
  });
});

describe("applyTones bei geteiltem Material", () => {
  it("teilt kein Material zwischen Netzen", () => {
    const shared = new MeshStandardMaterial();
    const root = new Group();
    const a = new Mesh(new BoxGeometry(), shared);
    a.userData.name = "chain_loop";
    const b = new Mesh(new BoxGeometry(), shared);
    b.userData.name = "frame_part";
    root.add(a, b);
    applyTones(root, { chain_loop: "due" }, PALETTE);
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
