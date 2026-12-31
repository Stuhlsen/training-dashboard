/* Reine three-Helfer für das 3D-Rad: ohne WebGL testbar. */

import { Mesh, type Box3, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, Vector3 } from "three";
import type { Tone } from "./scene-appearance";

export type Palette = Record<Tone, string>;

/** Originalfarben abgedunkelt, damit sich „bald" vom Rahmenbraun abhebt. */
const DIM = 0.45;
const GLOW = 0.35;
const MARGIN = 1.08;

/** Der Lader legt den Namen am Knoten ab, Teilnetze darunter haben keinen. */
export function bodyNameOf(object: Object3D | null): string | null {
  for (let node = object; node; node = node.parent) {
    if (typeof node.userData.name === "string") return node.userData.name;
  }
  return null;
}

/** Jedes Netz bekommt sein eigenes Material, sonst färbten sich Nachbarn mit. */
function paint(mesh: Mesh, color: string | null) {
  const original = (mesh.userData.original ??= mesh.material) as MeshStandardMaterial;
  if (mesh.material === original) mesh.material = original.clone();
  const material = mesh.material as MeshStandardMaterial;
  if (color) {
    material.color.set(color);
    material.emissive.set(color).multiplyScalar(GLOW);
  } else {
    material.color.copy(original.color).multiplyScalar(DIM);
    material.emissive.set("#000000");
  }
}

export function applyTones(root: Object3D, tones: Record<string, Tone>, palette: Palette) {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const tone = tones[bodyNameOf(object) ?? ""];
    paint(object, tone ? palette[tone] : null);
  });
}

/** Abstand, bei dem das Rad von der Seite ganz ins Bild passt. */
export function fitDistance(box: Box3, camera: PerspectiveCamera): number {
  const size = box.getSize(new Vector3());
  const tangent = Math.tan((camera.fov * Math.PI) / 360);
  const forHeight = size.y / 2 / tangent;
  const forWidth = size.x / 2 / (tangent * camera.aspect);
  return Math.max(forHeight, forWidth) * MARGIN + size.z / 2;
}
