/* Das 3D-Rad (Fahrplan 37 E2). Wird nur über React.lazy geladen: three und
   das Modell bleiben aus dem Haupt-Bundle heraus. */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { Box3, PerspectiveCamera, Vector3, type Group } from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import modelUrl from "../assets/bike-gravel.glb?url";
import { BOX_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE } from "../equipment-styles";
import { partTypeOfBody } from "./bike-parts-map";
import { LabelOverlay, LabelTracker, type PartLabel } from "./PartLabels";
import { sceneAppearance, type Status } from "./scene-appearance";
import { applyTones, bodyNameOf, fitDistance } from "./three-bike";
import { cssColor } from "./webgl";

/** Mehr Weg ist kein Antippen mehr, sondern Drehen. */
const TAP_SLOP_PX = 6;
const MIN_DISTANCE_M = 0.2;
/** Leicht von vorn und oben, Antriebsseite zum Betrachter. */
const VIEW_DIRECTION = new Vector3(0.18, 0.16, 1).normalize();

interface SceneProps {
  statuses: Record<string, Status>;
  selected: string | null;
  labels: PartLabel[];
  onSelect: (partType: string | null) => void;
}

/** Drehen und Zoomen; setzt die Kamera beim Start und bei `resetCount` neu. */
function Controls({ target, resetCount }: { target: Group; resetCount: number }) {
  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const invalidate = useThree((state) => state.invalidate);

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
    controls.update();
    invalidate();
    return () => controls.dispose();
  }, [camera, canvas, invalidate, target, resetCount]);

  return null;
}

type BikeProps = SceneProps & { resetCount: number; elements: RefObject<Map<string, HTMLElement>> };

function Bike({ statuses, selected, labels, onSelect, resetCount, elements }: BikeProps) {
  const gltf = useLoader(GLTFLoader, modelUrl, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  // Eigene Kopie: ein three-Objekt kann nur in einer Szene hängen.
  const root = useMemo(() => gltf.scene.clone(true), [gltf]);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const palette = {
      due: cssColor("--danger", "#e0524a"),
      soon: cssColor("--warn", "#ecc94b"),
      selected: cssColor("--accent", "#5aa2e6"),
    };
    applyTones(root, sceneAppearance(statuses, selected), palette);
    invalidate();
  }, [root, statuses, selected, invalidate]);

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > TAP_SLOP_PX) return;
    onSelect(partTypeOfBody(bodyNameOf(event.object) ?? ""));
  };

  return (
    <>
      <primitive object={root} onClick={onClick} />
      <Controls target={root} resetCount={resetCount} />
      <LabelTracker root={root} labels={labels} elements={elements} />
    </>
  );
}

export default function EquipmentScene(props: SceneProps) {
  const [resetCount, setResetCount] = useState(0);
  const elements = useRef(new Map<string, HTMLElement>());
  return (
    <div>
      <div style={{ ...BOX_STYLE, position: "relative", padding: 0, height: "clamp(240px, 52vw, 500px)", overflow: "hidden" }}>
        <Canvas
          frameloop="demand"
          dpr={[1, 2]}
          camera={{ fov: 30, near: 0.05, far: 30 }}
          onPointerMissed={() => props.onSelect(null)}
          role="img"
          aria-label="3D-Modell des Rads. Die Teile stehen auch in der Liste."
        >
          <hemisphereLight args={["#ffffff", "#3a342e", 2.4]} />
          <directionalLight position={[2, 3, 4]} intensity={1.8} />
          <directionalLight position={[-3, 2, -4]} intensity={1.2} />
          <Bike {...props} resetCount={resetCount} elements={elements} />
        </Canvas>
        <LabelOverlay labels={props.labels} elements={elements} onSelect={props.onSelect} />
      </div>
      <div style={{ ...ROW_STYLE, justifyContent: "space-between", marginTop: 8 }}>
        <span style={META_STYLE}>Ziehen dreht, Mausrad oder zwei Finger zoomen, Antippen zeigt das Teil.</span>
        <button type="button" style={GHOST_BUTTON_STYLE} onClick={() => setResetCount((count) => count + 1)}>
          Ansicht zurücksetzen
        </button>
      </div>
    </div>
  );
}
