import { fmtDateFull } from "../../core/format.js";
import { BOX_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, TEXT_STYLE } from "./equipment-styles";
import type { EquipmentItemView } from "./equipment-types";
import { formatKm, intervalTitle, isPlaceholder, partSubtitle, postponedText, remainingText, STATUS_VIEW } from "./equipment-view-model";

export function StatusPill({ status }: { status: EquipmentItemView["status"] }) {
  const { label, color } = STATUS_VIEW[status];
  return (
    <span style={{ ...META_STYLE, ...ROW_STYLE, gap: 6, flexShrink: 0, color: "var(--ink)" }}>
      <span aria-hidden style={{ width: 8, height: 8, borderRadius: "50%", background: color }} />
      {label}
    </span>
  );
}

function IntervalLine({ row }: { row: EquipmentItemView["intervals"][number] }) {
  const { interval, result, postponed } = row;
  const percent = Math.round(Math.min(1, Math.max(0, result.share)) * 100);
  return (
    <li style={{ padding: "8px 0" }}>
      <div style={{ ...ROW_STYLE, justifyContent: "space-between", marginBottom: 5 }}>
        <span style={{ ...TEXT_STYLE, fontSize: ".78rem" }}>{intervalTitle(interval)}</span>
        <span style={META_STYLE}>
          {remainingText(result)}
          {postponed && ` · ${postponedText(interval)}`}
        </span>
      </div>
      {result.status !== "unknown" && (
        <div
          role="progressbar"
          aria-label={intervalTitle(interval)}
          aria-valuenow={percent}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuetext={remainingText(result)}
          style={{ height: 4, borderRadius: 2, background: "var(--hair)", overflow: "hidden" }}
        >
          <div style={{ width: `${percent}%`, height: "100%", background: STATUS_VIEW[result.status].color }} />
        </div>
      )}
    </li>
  );
}

interface PartRowProps {
  view: EquipmentItemView;
  onEditPlan: () => void;
  /** Fehlt bei Schuhen: ihre Verwaltung kommt mit Fahrplan 38. */
  onEdit?: () => void;
  /** Aufgeklappt, auch wenn nichts drängt. */
  isOpen?: boolean;
}

/** Ein Teil (oder Schuh). Dringendes steht offen da, der Rest eingeklappt. */
export function PartRow({ view, onEditPlan, onEdit, isOpen }: PartRowProps) {
  const { item, status, totalKm, lastService, intervals } = view;
  const subtitle = partSubtitle(item);
  return (
    <details style={BOX_STYLE} open={isOpen || status === "due" || status === "soon"}>
      <summary style={{ cursor: "pointer" }}>
        <span style={{ ...ROW_STYLE, display: "inline-flex", width: "calc(100% - 20px)", justifyContent: "space-between" }}>
          <span style={{ ...TEXT_STYLE, color: "var(--ink)", fontWeight: 600 }}>{item.name}</span>
          <StatusPill status={status} />
        </span>
        <span style={{ ...META_STYLE, display: "block", marginTop: 4 }}>
          {subtitle && <>{subtitle} · </>}
          {isPlaceholder(item) && <>noch nicht in der Liste · </>}
          gesamt {formatKm(totalKm)}
          {lastService && ` · seit letztem Service (${fmtDateFull(lastService.date)}) ${formatKm(lastService.km)}`}
        </span>
      </summary>
      <ul style={{ listStyle: "none", margin: "8px 0", padding: 0 }}>
        {intervals.map((row) => (
          <IntervalLine key={row.interval.id} row={row} />
        ))}
        {intervals.length === 0 && <li style={META_STYLE}>Keine Erinnerung eingestellt.</li>}
      </ul>
      <div style={ROW_STYLE}>
        <button type="button" style={GHOST_BUTTON_STYLE} onClick={onEditPlan} aria-label={`Wartungsplan: ${item.name}`}>
          Wartungsplan
        </button>
        {onEdit && (
          <button type="button" style={GHOST_BUTTON_STYLE} onClick={onEdit} aria-label={`Teil ändern: ${item.name}`}>
            Teil ändern
          </button>
        )}
      </div>
    </details>
  );
}
