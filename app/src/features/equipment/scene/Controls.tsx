/* Drehen, Zoomen und die Fahrt zum gewählten Teil. */

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Box3, PerspectiveCamera, Vector3, type Group } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { boxOf, fitDistance, focusView } from "./three-bike";

const MIN_DISTANCE_M = 0.2;
/** Leicht von vorn und oben, Antriebsseite zum Betrachter. */
const VIEW_DIRECTION = new Vector3(0.18, 0.16, 1).normalize();
/** Anteil des Restwegs je Bild. */
const FLY_STEP = 0.16;
const ARRIVED_M = 0.003;

interface ControlsProps {
  target: Group;
  /** Jede Änderung stellt die Gesamtansicht wieder her. */
  resetCount: number;
  /** Bauteile, zu denen die Kamera fahren soll. */
  focus: readonly string[] | null;
}

export function Controls({ target, resetCount, focus }: ControlsProps) {
  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);
  const controlsRef = useRef<OrbitControls | null>(null);
  const goal = useRef<{ target: Vector3; position: Vector3 } | null>(null);

  useEffect(() => {
    const box = new Box3().setFromObject(target);
    const center = box.getCenter(new Vector3());
    const distance = fitDistance(box, camera as PerspectiveCamera);
    camera.position.copy(center).addScaledVector(VIEW_DIRECTION, distance);
    const controls = new OrbitControls(camera, canvas);
    controls.target.copy(center);
    controls.zoomToCursor = true;
    controls.minDistance = MIN_DISTANCE_M;
    controls.maxDistance = distance * 1.5;
    // Senkrecht wischen scrollt weiter die Seite.
    if (controls.domElement) controls.domElement.style.touchAction = "pan-y";
    controls.addEventListener("change", () => invalidate());
    // Wer selbst dreht, bricht die Fahrt ab.
    controls.addEventListener("start", () => (goal.current = null));
    controls.update();
    controlsRef.current = controls;
    goal.current = null;
    invalidate();
    return () => controls.dispose();
  }, [camera, canvas, invalidate, target, resetCount]);

  useEffect(() => {
    const controls = controlsRef.current;
    const box = focus && boxOf(target, focus);
    if (!controls || !box) return;
    const from = camera.position.clone().sub(controls.target);
    const view = focusView(box, from, camera as PerspectiveCamera);
    goal.current = { target: view.target, position: view.target.clone().addScaledVector(view.direction, view.distance) };
    invalidate();
  }, [camera, invalidate, target, focus]);

  useFrame((state) => {
    const controls = controlsRef.current;
    const next = goal.current;
    if (!controls || !next) return;
    const step = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : FLY_STEP;
    controls.target.lerp(next.target, step);
    state.camera.position.lerp(next.position, step);
    if (state.camera.position.distanceTo(next.position) < ARRIVED_M) goal.current = null;
    controls.update();
    state.invalidate();
  });

  return null;
}
