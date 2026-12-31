import { lazy, Suspense, useMemo, useState, type ReactNode } from "react";
import type { BikeType } from "../../api/supabase/equipment";
import { GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { PART_LABELS } from "./equipment-tasks";
import type { EquipmentItemView } from "./equipment-types";
import { isPlaceholder, STATUS_VIEW } from "./equipment-view-model";
import { SelectField } from "./form-fields";
import { BIKE_PARTS } from "./scene/bike-parts-map";
import { statusByPartType, urgentPartTypes } from "./scene/scene-appearance";
import { tyreShapes, type TyreShapes } from "./scene/tyre-spec";
import { hasWebGL } from "./scene/webgl";
import { SceneBoundary } from "./SceneBoundary";

const EquipmentScene = lazy(() => import("./scene/EquipmentScene"));

type Mode = "3d" | "list";

interface BikeViewProps {
  parts: EquipmentItemView[];
  bikeType: BikeType | null;
  initialMode: Mode;
  /** Dasselbe Detail wie in der Liste, aufgeklappt. */
  renderPart: (part: EquipmentItemView) => ReactNode;
  /** Die Liste. */
  children: ReactNode;
}

/** Ein Schild je fälligem Teil, das im Modell eine Stelle hat. */
const labelsFor = (parts: EquipmentItemView[]) =>
  urgentPartTypes(statusByPartType(parts))
    .filter(([partType]) => partType in BIKE_PARTS)
    .map(([partType, status]) => ({ partType, status, text: `${PART_LABELS[partType] ?? partType} · ${STATUS_VIEW[status].label}` }));

/** Auch Verstecktes lässt sich so ansteuern. */
const PART_OPTIONS: Array<[string, string]> = [
  ["", "Nichts ausgewählt"],
  ...Object.keys(BIKE_PARTS).map((partType): [string, string] => [partType, PART_LABELS[partType] ?? partType]),
];

function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  return (
    <div style={ROW_STYLE} role="group" aria-label="Ansicht">
      {([["3d", "3D"], ["list", "Liste"]] as const).map(([key, label]) => (
        <button
          key={key}
          type="button"
          aria-pressed={mode === key}
          style={{ ...GHOST_BUTTON_STYLE, background: mode === key ? "rgba(255,255,255,.14)" : "transparent" }}
          onClick={() => onChange(key)}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Rad in 3D oder als Liste (Fahrplan 37 E2). Ohne WebGL nur die Liste. */
export function BikeView({ parts, bikeType, initialMode, renderPart, children }: BikeViewProps) {
  const [isSupported] = useState(hasWebGL);
  const [mode, setMode] = useState<Mode>(initialMode);
  const [selected, setSelected] = useState<string | null>(null);
  const [hasFailed, setHasFailed] = useState(false);
  const statuses = statusByPartType(parts);
  const urgent = urgentPartTypes(statuses);
  // Gleiche Teile, gleiches Array: sonst sucht die Szene ihre Stellen bei jedem Rendern neu.
  const labels = useMemo(() => labelsFor(parts), [parts]);
  // Gleiche Reifen, gleiches Objekt: sonst baut die Szene das Rad neu und die Drehung ist weg.
  const tyreKey = JSON.stringify(tyreShapes(parts));
  const tyres = useMemo(() => JSON.parse(tyreKey) as TyreShapes, [tyreKey]);
  const shown = parts.filter((part) => part.item.partType === selected);

  if (!isSupported) return <>{children}</>;
  if (hasFailed) {
    return (
      <>
        <p style={{ ...TEXT_STYLE, margin: "14px 0 0" }}>Die 3D-Ansicht lädt gerade nicht. Hier ist die Liste.</p>
        {children}
      </>
    );
  }
  return (
    <div style={{ marginTop: 14 }}>
      <ModeSwitch mode={mode} onChange={setMode} />
      {mode === "list" ? (
        children
      ) : (
        <div style={{ ...STACK_STYLE, gap: 10, margin: "10px 0 14px" }}>
          <SelectField label="Teil am Rad zeigen" value={selected ?? ""} options={PART_OPTIONS} onChange={(partType) => setSelected(partType || null)} />
          <SceneBoundary onFail={() => setHasFailed(true)}>
            <Suspense fallback={<p style={TEXT_STYLE}>Lade 3D-Rad …</p>}>
              <EquipmentScene statuses={statuses} selected={selected} labels={labels} tyres={tyres} onSelect={setSelected} />
            </Suspense>
          </SceneBoundary>
          {bikeType !== "gravel" && <span style={META_STYLE}>Beispielmodell: ein Gravelrad.</span>}
          <div style={ROW_STYLE}>
            {urgent.filter(([partType]) => !(partType in BIKE_PARTS)).map(([partType, status]) => (
              <button key={partType} type="button" style={GHOST_BUTTON_STYLE} onClick={() => setSelected(partType)}>
                <span aria-hidden style={{ color: STATUS_VIEW[status].color }}>● </span>
                {PART_LABELS[partType] ?? partType} · {STATUS_VIEW[status].label}
              </button>
            ))}
          </div>
          {shown.map((part) => (
            <div key={part.item.id}>{renderPart(part)}</div>
          ))}
          {shown.some((part) => isPlaceholder(part.item)) && <span style={META_STYLE}>Die Form ist ein Beispiel.</span>}
          {selected && shown.length === 0 && (
            <p style={{ ...TEXT_STYLE, margin: 0 }}>{PART_LABELS[selected] ?? selected} ist an diesem Rad nicht angelegt.</p>
          )}
        </div>
      )}
    </div>
  );
}
