import { useState } from "react";
import { usePlaceholderParts } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import { GlassCard } from "../../components/GlassCard";
import { HEADING_STYLE } from "../settings/section-styles";
import { GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, TEXT_STYLE } from "./equipment-styles";
import { PART_LABELS } from "./equipment-tasks";
import { groupPlaceholders, partSubtitle } from "./equipment-view-model";
import { ErrorList } from "./form-fields";

/** Nur für Admins: selbst eingetragene Teile in die gemeinsame Liste holen. */
export function PlaceholderAdmin() {
  const { parts, isError, isPending, adopt } = usePlaceholderParts(true);
  const [error, setError] = useState<string | null>(null);
  const groups = groupPlaceholders(parts);

  const onAdopt = async (group: Equipment[]) => {
    setError(null);
    const result = await adopt(group);
    if (!result.ok) setError(`Das hat nicht geklappt: ${result.error.message}`);
  };

  return (
    <GlassCard style={{ padding: "18px 20px" }}>
      <h2 style={{ ...HEADING_STYLE, marginTop: 0 }}>Teile, die in der Liste fehlen (Admin)</h2>
      {isError && <p style={TEXT_STYLE}>Die Teile laden gerade nicht.</p>}
      {!isError && groups.length === 0 && <p style={TEXT_STYLE}>Alles aufgenommen.</p>}
      {groups.map((group) => (
        <div key={group[0].id} style={{ ...ROW_STYLE, justifyContent: "space-between", padding: "8px 0" }}>
          <span>
            <span style={{ ...TEXT_STYLE, color: "var(--ink)" }}>{partSubtitle(group[0])}</span>{" "}
            <span style={META_STYLE}>
              {PART_LABELS[group[0].partType ?? "custom"]}
              {group.length > 1 && ` · ${group.length}×`}
            </span>
          </span>
          <button type="button" disabled={isPending} style={GHOST_BUTTON_STYLE} onClick={() => void onAdopt(group)}>
            In die Liste aufnehmen
          </button>
        </div>
      ))}
      <ErrorList errors={error ? [error] : []} />
    </GlassCard>
  );
}
