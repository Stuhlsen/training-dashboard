/* Die Reifen am 3D-Rad so, wie sie eingetragen sind (Fahrplan 37, V2b):
   Straße glatt, Gravel mit Stollen, beide in der eingetragenen Breite. */

import { BufferAttribute, Mesh, TorusGeometry, Vector3, type Object3D } from "three";
import { boxOf, meshesOf } from "./three-bike";
import { MODEL_WIDTH_MM, WHEELS, type TyreShapes } from "./tyre-spec";

/** Radius, auf dem der Reifen in der Felge sitzt, in Metern. */
const BEAD_M = 0.311;
const SEAT_M = 0.002;

/** So viel vom glatten Schlauch darf die Dichtmilch ausfüllen. */
const SEALANT_FILL = 0.9;

/** Ein Punkt im Reifenquerschnitt: Abstand zur Nabe und Abstand zur Radebene. */
type Section = (radius: number, z: number) => [number, number];

const scaled =
  (factor: number): Section =>
  (radius, z) => [BEAD_M + (radius - BEAD_M) * factor, z * factor];

/** Alles, was aus dem glatten Schlauch ragen würde, nach innen holen. */
const tucked =
  (tube: number): Section =>
  (radius, z) => {
    const outward = radius - (BEAD_M - SEAT_M + tube);
    const shrink = Math.min(1, (tube * SEALANT_FILL) / Math.hypot(outward, z));
    return [radius - outward * (1 - shrink), z * shrink];
  };

/** Den Querschnitt rundum umformen; die geteilte Form bleibt. */
function reshape(mesh: Mesh, center: Vector3, section: Section) {
  const source = mesh.geometry.getAttribute("position");
  const positions = new Float32Array(source.count * 3);
  const inverse = mesh.matrixWorld.clone().invert();
  const point = new Vector3();
  for (let i = 0; i < source.count; i++) {
    point.fromBufferAttribute(source, i).applyMatrix4(mesh.matrixWorld);
    const radius = Math.hypot(point.x - center.x, point.y - center.y);
    const [next, z] = section(radius, point.z);
    const scale = radius > 0 ? next / radius : 1;
    point.set(center.x + (point.x - center.x) * scale, center.y + (point.y - center.y) * scale, z);
    point.applyMatrix4(inverse).toArray(positions, i * 3);
  }
  const geometry = mesh.geometry.clone();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  mesh.geometry = geometry;
}

function smoothTyre(root: Object3D, body: string, center: Vector3, widthMm: number) {
  const old = meshesOf(root, [body]);
  const tube = widthMm / 2000;
  const tyre = new Mesh(new TorusGeometry(BEAD_M - SEAT_M + tube, tube, 24, 128), old[0].material);
  tyre.userData.name = body;
  tyre.position.copy(center);
  old.forEach((mesh) => mesh.removeFromParent());
  root.add(tyre);
}

/** Verändert die übergebene Kopie der Szene. */
export function applyTyreShapes(root: Object3D, shapes: TyreShapes) {
  for (const wheel of WHEELS) {
    const shape = shapes[wheel];
    const body = `tyre_${wheel}`;
    const center = boxOf(root, [body])?.getCenter(new Vector3());
    if (!shape || !center) continue;
    const factor = shape.widthMm / MODEL_WIDTH_MM;
    // Die Dichtmilch liegt im Reifen und muss mit ihm schrumpfen.
    const sealant = meshesOf(root, [`sealant_${wheel}`]);
    sealant.forEach((mesh) => reshape(mesh, center, scaled(factor)));
    if (shape.isSmooth) {
      // Ohne Stollen ist der Reifen flacher, sonst sticht die Milch durch.
      sealant.forEach((mesh) => reshape(mesh, center, tucked(shape.widthMm / 2000)));
      smoothTyre(root, body, center, shape.widthMm);
    } else meshesOf(root, [body]).forEach((mesh) => reshape(mesh, center, scaled(factor)));
  }
}
