/* Reine three-Helfer für das 3D-Rad: ohne WebGL testbar. */

import { Box3, Mesh, type MeshStandardMaterial, type Object3D, type PerspectiveCamera, Vector3 } from "three";
import type { Look, Tone } from "./scene-appearance";

export type Palette = Record<Tone, string>;

/** Originalfarben abgedunkelt, damit sich „bald" vom Rahmenbraun abhebt. */
const DIM = 0.45;
const GLOW = 0.35;
const MARGIN = 1.08;
/** Darunter ist ein Bauteil nur Kulisse und lässt Antippen durch. */
const GHOST_LIMIT = 0.2;
const FOCUS_MARGIN = 1.15;
const MIN_FOCUS_M = 0.75;
/** Weiter von der Mitte weg sitzt ein Teil klar auf einer Radseite. */
const SIDE_M = 0.03;

/** Der Lader legt den Namen am Knoten ab, Teilnetze darunter haben keinen. */
export function bodyNameOf(object: Object3D | null): string | null {
  for (let node = object; node; node = node.parent) {
    if (typeof node.userData.name === "string") return node.userData.name;
  }
  return null;
}

/** Jedes Netz bekommt sein eigenes Material, sonst färbten sich Nachbarn mit. */
function paint(mesh: Mesh, color: string | null, opacity: number) {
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
  const isTransparent = opacity < 1;
  if (material.transparent !== isTransparent) material.needsUpdate = true;
  material.transparent = isTransparent;
  material.opacity = opacity;
  material.depthWrite = !isTransparent;
  mesh.userData.isGhost = opacity < GHOST_LIMIT;
}

export function applyLooks(root: Object3D, looks: Record<string, Look>, palette: Record<Tone, string>) {
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const look = looks[bodyNameOf(object) ?? ""];
    paint(object, look?.tone ? palette[look.tone] : null, look?.opacity ?? 1);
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

export function meshesOf(root: Object3D, bodies: readonly string[]): Mesh[] {
  root.updateWorldMatrix(true, true);
  const meshes: Mesh[] = [];
  root.traverse((object) => {
    if (object instanceof Mesh && bodies.includes(bodyNameOf(object) ?? "")) meshes.push(object);
  });
  return meshes;
}

export function boxOf(root: Object3D, bodies: readonly string[]): Box3 | null {
  const box = meshesOf(root, bodies).reduce((result, mesh) => result.expandByObject(mesh), new Box3());
  return box.isEmpty() ? null : box;
}

/** Ein Punkt auf der Oberfläche, möglichst nah an der Mitte: bei Kette oder
 *  Reifen liegt die Mitte selbst in der Luft. */
export function anchorOf(root: Object3D, bodies: readonly string[]): Vector3 | null {
  for (const body of bodies) {
    const meshes = meshesOf(root, [body]);
    const center = boxOf(root, [body])?.getCenter(new Vector3());
    if (!center) continue;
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

/** Wohin die Kamera für diese Stelle fährt und von wo sie schaut. */
export function focusView(box: Box3, from: Vector3, camera: PerspectiveCamera) {
  const target = box.getCenter(new Vector3());
  const distance = Math.max(fitDistance(box, camera) * FOCUS_MARGIN, MIN_FOCUS_M);
  const direction = from.clone().normalize();
  if (Math.abs(target.z) > SIDE_M) {
    direction.z = Math.sign(target.z) * Math.max(Math.abs(direction.z), 0.8);
    direction.normalize();
  }
  return { target, direction, distance };
}
