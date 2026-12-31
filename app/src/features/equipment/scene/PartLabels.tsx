/* Schilder an den fälligen Teilen: HTML über der Szene, bei jedem Bild auf die
   Stelle am Rad gerechnet. */

import { useEffect, useMemo, type RefObject } from "react";
import { invalidate as requestFrame, useFrame, useThree } from "@react-three/fiber";
import type { Object3D } from "three";
import { GHOST_BUTTON_STYLE } from "../equipment-styles";
import { STATUS_VIEW } from "../equipment-view-model";
import { BIKE_PARTS } from "./bike-parts-map";
import { stackLabels } from "./label-layout";
import type { Urgent } from "./scene-appearance";
import { anchorOf } from "./three-bike";

export interface PartLabel {
  partType: string;
  status: Urgent;
  text: string;
}

/** So weit steht ein Schild über seinem Teil. */
const LIFT_PX = 30;

type Elements = RefObject<Map<string, HTMLElement>>;

/** Läuft in der Szene und verschiebt die HTML-Elemente. */
export function LabelTracker({ root, labels, elements }: { root: Object3D; labels: PartLabel[]; elements: Elements }) {
  const invalidate = useThree((state) => state.invalidate);
  const anchors = useMemo(
    () => new Map(labels.map(({ partType }) => [partType, anchorOf(root, BIKE_PARTS[partType] ?? [])])),
    [root, labels],
  );
  useEffect(() => invalidate(), [anchors, invalidate]);

  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const shown = [...anchors].flatMap(([partType, anchor]) => {
      const element = elements.current.get(partType);
      if (!element || !anchor) return [];
      const point = anchor.clone().project(camera);
      const x = ((point.x + 1) / 2) * size.width;
      const y = ((1 - point.y) / 2) * size.height;
      const isInside = x >= 0 && x <= size.width && y >= 0 && y <= size.height && point.z < 1;
      element.style.visibility = isInside ? "visible" : "hidden";
      if (!isInside) return [];
      const { offsetWidth: width, offsetHeight: height } = element.firstElementChild as HTMLElement;
      const left = Math.min(Math.max(x - width / 2, 4), size.width - width - 4);
      return [{ element, x, y, box: { x: left, y: Math.max(y - LIFT_PX - height, 4), width, height } }];
    });
    const tops = stackLabels(shown.map(({ box }) => box));
    shown.forEach(({ element, x, y, box }, index) => {
      const [label, stem, dot] = element.children as unknown as HTMLElement[];
      label.style.transform = `translate(${box.x}px, ${Math.max(tops[index], 4)}px)`;
      const top = Math.max(tops[index], 4) + box.height;
      stem.style.transform = `translate(${x}px, ${top}px)`;
      stem.style.height = `${Math.max(y - top, 0)}px`;
      dot.style.transform = `translate(${x - 3}px, ${y - 3}px)`;
    });
  });

  return null;
}

const PINNED = { position: "absolute", top: 0, left: 0 } as const;

export function LabelOverlay({ labels, elements, onSelect }: { labels: PartLabel[]; elements: Elements; onSelect: (partType: string) => void }) {
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {labels.map(({ partType, status, text }) => (
        <div
          key={partType}
          style={{ visibility: "hidden" }}
          ref={(element) => {
            if (!element) return;
            const map = elements.current;
            map.set(partType, element);
            // Beim ersten Laden ist die Seite kurz versteckt. Kommt das Schild
            // zurück, zeichnet die Szene von selbst kein neues Bild.
            requestFrame();
            return () => void map.delete(partType);
          }}
        >
          <button
            type="button"
            onClick={() => onSelect(partType)}
            style={{ ...GHOST_BUTTON_STYLE, ...PINNED, pointerEvents: "auto", padding: "3px 9px", whiteSpace: "nowrap", color: "var(--ink)", background: "rgba(20,18,16,.85)", borderColor: STATUS_VIEW[status].color }}
          >
            {text}
          </button>
          <span aria-hidden style={{ ...PINNED, width: 1, background: STATUS_VIEW[status].color }} />
          <span aria-hidden style={{ ...PINNED, width: 6, height: 6, borderRadius: "50%", background: STATUS_VIEW[status].color }} />
        </div>
      ))}
    </div>
  );
}
