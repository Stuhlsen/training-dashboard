import { GlassCard } from "../../components/GlassCard";
import { HEADING_STYLE } from "../settings/section-styles";
import { disabledStyle, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, TEXT_STYLE } from "./equipment-styles";
import { intervalTitle, remainingText, taskLabel } from "./equipment-view-model";
import { StatusPill } from "./PartRow";
import type { DueRow } from "./service-view-model";

interface DueListProps {
  title: string;
  groups: Record<"due" | "soon" | "later", DueRow[]>;
  /** Bei mehreren Rädern steht dabei, welches gemeint ist. */
  withDevice: boolean;
  isBusy: boolean;
  onDone: (row: DueRow) => void;
  onSwap: (row: DueRow) => void;
}

type RowActions = Omit<DueListProps, "title" | "groups">;

function DueLine({ row, withDevice, isBusy, onDone, onSwap }: { row: DueRow } & RowActions) {
  const { view, deviceId, deviceName } = row;
  const { interval, result } = row.row;
  const isSwap = interval.task === "replace";
  const label = `${view.item.name}, ${taskLabel(interval)}`;
  return (
    <li style={{ ...ROW_STYLE, justifyContent: "space-between", padding: "8px 0", borderTop: "1px solid var(--hair)" }}>
      <div style={{ flex: "1 1 220px" }}>
        <div style={{ ...TEXT_STYLE, color: "var(--ink)" }}>
          {view.item.name}: {intervalTitle(interval)}
        </div>
        <div style={META_STYLE}>
          {remainingText(result)}
          {withDevice && deviceName && ` · ${deviceName}`}
        </div>
      </div>
      <StatusPill status={result.status} />
      {/* Schuhe tauscht man nicht am Rad: ihre Verwaltung kommt mit Fahrplan 38. */}
      {(!isSwap || deviceId) && (
        <button
          type="button"
          style={{ ...GHOST_BUTTON_STYLE, ...disabledStyle(isBusy) }}
          disabled={isBusy}
          aria-label={`${isSwap ? "Tauschen" : "Erledigt"}: ${label}`}
          onClick={() => (isSwap ? onSwap(row) : onDone(row))}
        >
          {isSwap ? "Tauschen" : "Erledigt"}
        </button>
      )}
    </li>
  );
}

/** Was ist dran? Über alle Räder, Dringendes zuerst (Fahrplan 35 E5). */
export function DueList({ title, groups, ...actions }: DueListProps) {
  const { due, soon, later } = groups;
  if (due.length + soon.length + later.length === 0) return null;
  const list = (rows: DueRow[]) => (
    <ul style={{ listStyle: "none", margin: "10px 0 0", padding: 0 }}>
      {rows.map((row) => (
        <DueLine key={row.row.interval.id} row={row} {...actions} />
      ))}
    </ul>
  );
  return (
    <GlassCard style={{ padding: "18px 20px" }}>
      <h2 style={{ ...HEADING_STYLE, margin: 0 }}>{title}</h2>
      {due.length + soon.length > 0 && list([...due, ...soon])}
      {later.length > 0 && (
        <details style={{ marginTop: 10 }}>
          <summary style={{ ...TEXT_STYLE, cursor: "pointer" }}>Später ({later.length})</summary>
          {list(later)}
        </details>
      )}
    </GlassCard>
  );
}
