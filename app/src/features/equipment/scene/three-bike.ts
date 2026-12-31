/* Reine three-Helfer für das 3D-Rad: ohne WebGL testbar. */

import { Box3, Mesh, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, Vector3 } from "three";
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

/** Ein Punkt auf der Oberfläche, möglichst nah an der Mitte: bei Kette oder
 *  Reifen liegt die Mitte selbst in der Luft. */
export function anchorOf(root: Object3D, bodies: readonly string[]): Vector3 | null {
  root.updateWorldMatrix(true, true);
  for (const body of bodies) {
    const meshes: Mesh[] = [];
    root.traverse((object) => {
      if (object instanceof Mesh && bodyNameOf(object) === body) meshes.push(object);
    });
    if (meshes.length === 0) continue;
    const center = meshes.reduce((box, mesh) => box.expandByObject(mesh), new Box3()).getCenter(new Vector3());
    const point = new Vector3();
    let nearest: Vector3 | null = null;
    for (const mesh of meshes) {
      const position = mesh.geometry.getAttribute("position");
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
        if (!nearest || point.distanceToSquared(center) < nearest.distanceToSquared(center)) nearest = point.clone();
      }
    }
    return nearest;
  }
  return null;
}
