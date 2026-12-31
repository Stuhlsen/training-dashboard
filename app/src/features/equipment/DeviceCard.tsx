import type { Equipment } from "../../api/supabase/equipment";
import { GlassCard } from "../../components/GlassCard";
import { HEADING_STYLE } from "../settings/section-styles";
import { BOX_STYLE, DANGER_BUTTON_STYLE, GHOST_BUTTON_STYLE, META_STYLE, PRIMARY_BUTTON_STYLE, ROW_STYLE, TEXT_STYLE } from "./equipment-styles";
import { BikeView } from "./BikeView";
import { BIKE_TYPE_LABELS } from "./equipment-tasks";
import type { DeviceView, EquipmentItemView } from "./equipment-types";
import { formatKm, historyHint } from "./equipment-view-model";
import { PartRow, StatusPill } from "./PartRow";

interface DeviceCardProps {
  view: DeviceView;
  /** Name des Rads, das auf der Rolle steht. */
  mountedBikeName: string | null;
  onEdit: () => void;
  onRemove: () => void;
  onMakeDefault: () => void;
  onAddPart: () => void;
  onService: () => void;
  /** Fehlt, solange nichts im Servicebuch steht. */
  onOpenBook?: () => void;
  onEditPart: (part: Equipment) => void;
  onEditPlan: (part: EquipmentItemView) => void;
}

function describe(device: Equipment, mountedBikeName: string | null): string {
  if (device.kind === "bike") return BIKE_TYPE_LABELS[device.bikeType ?? "road"];
  if (device.kind === "smart_bike") return "Smart-Bike";
  return mountedBikeName ? `Rolle · darauf steht ${mountedBikeName}` : "Rolle";
}

export function DeviceCard(props: DeviceCardProps) {
  const { view, mountedBikeName, onEdit, onRemove, onMakeDefault, onAddPart, onService, onOpenBook, onEditPart, onEditPlan } = props;
  const { item, parts, totalKm, status } = view;
  const isBike = item.kind === "bike";
  const needsSetup = isBike && parts.length === 0;
  const hint = historyHint(parts);
  const partRow = (part: EquipmentItemView, isOpen?: boolean) => (
    <PartRow key={part.item.id} view={part} isOpen={isOpen} onEditPlan={() => onEditPlan(part)} onEdit={() => onEditPart(part.item)} />
  );
  const list = (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 340px), 1fr))",
        alignItems: "start",
        gap: 10,
        margin: "14px 0",
      }}
    >
      {parts.map((part) => partRow(part))}
    </div>
  );
  return (
    <GlassCard style={{ padding: "18px 20px" }}>
      <section aria-label={item.name}>
        <div style={{ ...ROW_STYLE, justifyContent: "space-between" }}>
          <div>
            <h2 style={{ ...HEADING_STYLE, fontSize: "1.1rem", margin: 0 }}>{item.name}</h2>
            <div style={{ ...META_STYLE, marginTop: 4 }}>
              {describe(item, mountedBikeName)} · gesamt {formatKm(totalKm)}
              {item.isDefault && (isBike ? " · Standardrad" : " · Standard drinnen")}
            </div>
          </div>
          {parts.length > 0 && <StatusPill status={status} />}
        </div>

        {needsSetup && (
          <div style={{ ...BOX_STYLE, marginTop: 14 }}>
            <p style={{ ...TEXT_STYLE, marginBottom: 10 }}>
              Dieses Rad hat noch keine Teile. Beantworte ein paar Fragen, dann steht dein Wartungsplan.
            </p>
            <button type="button" style={PRIMARY_BUTTON_STYLE} onClick={onEdit}>
              Rad einrichten
            </button>
          </div>
        )}
        {hint && <p style={{ ...TEXT_STYLE, ...META_STYLE, marginTop: 12 }}>{hint}</p>}

        {isBike && parts.length > 0 ? (
          <BikeView
            parts={parts}
            bikeType={item.bikeType}
            initialMode={item.isDefault ? "3d" : "list"}
            renderPart={(part) => partRow(part, true)}
          >
            {list}
          </BikeView>
        ) : (
          list
        )}

        <div style={ROW_STYLE}>
          {/* Erst einrichten: mit einem einzelnen Teil gälte das Rad schon als
              eingerichtet, und der Vorschlag käme nie. */}
          {!needsSetup && (
            <>
              <button type="button" style={GHOST_BUTTON_STYLE} onClick={onService}>
                Service eintragen
              </button>
              <button type="button" style={GHOST_BUTTON_STYLE} onClick={onAddPart}>
                Teil hinzufügen
              </button>
              <button type="button" style={GHOST_BUTTON_STYLE} onClick={onEdit}>
                {isBike ? "Rad ändern" : "Gerät ändern"}
              </button>
            </>
          )}
          {onOpenBook && (
            <button type="button" style={GHOST_BUTTON_STYLE} onClick={onOpenBook}>
              Servicebuch
            </button>
          )}
          {!item.isDefault && (
            <button type="button" style={GHOST_BUTTON_STYLE} onClick={onMakeDefault}>
              {isBike ? "Als Standardrad" : "Als Standard drinnen"}
            </button>
          )}
          <button type="button" style={DANGER_BUTTON_STYLE} onClick={onRemove}>
            Entfernen
          </button>
        </div>
      </section>
    </GlassCard>
  );
}
