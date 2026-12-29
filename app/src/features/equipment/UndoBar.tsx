import { disabledStyle, GHOST_BUTTON_STYLE, ROW_STYLE, TEXT_STYLE } from "./equipment-styles";

interface UndoBarProps {
  text: string;
  isBusy: boolean;
  onUndo: () => void;
  onClose: () => void;
}

/** Zusammenfassung nach dem Eintragen. Klebt unten am Fenster, damit man sie
 *  auch sieht, wenn man weiter unten auf der Seite war. */
export function UndoBar({ text, isBusy, onUndo, onClose }: UndoBarProps) {
  return (
    <div
      role="status"
      style={{
        ...ROW_STYLE,
        position: "sticky",
        bottom: 16,
        zIndex: 5,
        justifyContent: "space-between",
        padding: "12px 16px",
        border: "1px solid var(--hair)",
        borderRadius: "var(--radius-sm)",
        background: "var(--card-solid)",
      }}
    >
      <span style={{ ...TEXT_STYLE, color: "var(--ink)", flex: "1 1 220px" }}>{text}</span>
      <button type="button" style={{ ...GHOST_BUTTON_STYLE, ...disabledStyle(isBusy) }} disabled={isBusy} onClick={onUndo}>
        Rückgängig
      </button>
      <button type="button" style={GHOST_BUTTON_STYLE} onClick={onClose}>
        Passt so
      </button>
    </div>
  );
}
