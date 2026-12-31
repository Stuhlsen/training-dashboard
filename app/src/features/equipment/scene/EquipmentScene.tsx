/* Das 3D-Rad (Fahrplan 37 E2). Wird nur über React.lazy geladen: three und
   das Modell bleiben aus dem Haupt-Bundle heraus. */

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { Canvas, useLoader, useThree, type ThreeEvent } from "@react-three/fiber";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import modelUrl from "../assets/bike-gravel.glb?url";
import { BOX_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE } from "../equipment-styles";
import { BIKE_PARTS, partTypeOfBody } from "./bike-parts-map";
import { Controls } from "./Controls";
import { LabelOverlay, LabelTracker, type PartLabel } from "./PartLabels";
import { sceneAppearance, type Status } from "./scene-appearance";
import { applyLooks, bodyNameOf } from "./three-bike";
import { applyTyreShapes } from "./tyre-shape";
import type { TyreShapes } from "./tyre-spec";
import { cssColor } from "./webgl";

/** Mehr Weg ist kein Antippen mehr, sondern Drehen. */
const TAP_SLOP_PX = 6;

interface SceneProps {
  statuses: Record<string, Status>;
  selected: string | null;
  labels: PartLabel[];
  tyres: TyreShapes;
  onSelect: (partType: string | null) => void;
}

type BikeProps = SceneProps & { resetCount: number; elements: RefObject<Map<string, HTMLElement>> };

function Bike({ statuses, selected, labels, tyres, onSelect, resetCount, elements }: BikeProps) {
  const gltf = useLoader(GLTFLoader, modelUrl, (loader) => loader.setMeshoptDecoder(MeshoptDecoder));
  // Eigene Kopie: ein three-Objekt kann nur in einer Szene hängen.
  const root = useMemo(() => {
    const copy = gltf.scene.clone(true);
    applyTyreShapes(copy, tyres);
    return copy;
  }, [gltf, tyres]);
  const invalidate = useThree((state) => state.invalidate);

  useEffect(() => {
    const palette = {
      due: cssColor("--danger", "#e0524a"),
      soon: cssColor("--warn", "#ecc94b"),
      selected: cssColor("--accent", "#5aa2e6"),
    };
    applyLooks(root, sceneAppearance(statuses, selected), palette);
    invalidate();
  }, [root, statuses, selected, invalidate]);

  const onClick = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    if (event.delta > TAP_SLOP_PX) return;
    // Durch Durchscheinendes tippt man hindurch.
    const hit = event.intersections.find(({ object }) => !object.userData.isGhost)?.object ?? event.object;
    onSelect(partTypeOfBody(bodyNameOf(hit) ?? ""));
  };

  return (
    <>
      <primitive object={root} onClick={onClick} />
      <Controls target={root} resetCount={resetCount} focus={BIKE_PARTS[selected ?? ""] ?? null} />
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
        <button
          type="button"
          style={GHOST_BUTTON_STYLE}
          onClick={() => {
            props.onSelect(null);
            setResetCount((count) => count + 1);
          }}
        >
          Ansicht zurücksetzen
        </button>
      </div>
    </div>
  );
}
