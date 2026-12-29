import { useEffect, useId, useRef, type ReactNode } from "react";
import { HEADING_STYLE } from "../settings/section-styles";
import { GHOST_BUTTON_STYLE, ROW_STYLE } from "./equipment-styles";

const LEAVE_QUESTION = "Deine Eingaben sind noch nicht gespeichert. Trotzdem schließen?";

interface EquipmentDialogProps {
  title: string;
  /** Gibt es ungespeicherte Eingaben? Dann wird vor dem Schließen gefragt. */
  isDirty: boolean;
  onClose: () => void;
  /** Bekommt das geschützte Schließen, z. B. für „Abbrechen". */
  children: (requestClose: () => void) => ReactNode;
}

/** Eingabe-Fenster des Ausrüstungs-Tabs. Natives <dialog>: der Rest der Seite
 *  ist gesperrt, es bleiben also nur Schließen, Zurück und Neuladen — alle
 *  drei fragen nach (K4 A8). */
export function EquipmentDialog({ title, isDirty, onClose, children }: EquipmentDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    if (!isDirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    // Zurück-Taste: Ein Zwischen-Eintrag im Verlauf fängt sie ab, die Seite
    // bleibt dabei stehen. (useBlocker gibt es mit BrowserRouter nicht.)
    const guard = () => window.history.pushState({ ...window.history.state, equipmentGuard: true }, "");
    if (!window.history.state?.equipmentGuard) guard();
    const onBack = () => {
      if (window.confirm(LEAVE_QUESTION)) onClose();
      else guard();
    };
    window.addEventListener("beforeunload", warn);
    window.addEventListener("popstate", onBack);
    return () => {
      window.removeEventListener("beforeunload", warn);
      window.removeEventListener("popstate", onBack);
    };
  }, [isDirty, onClose]);

  const requestClose = () => {
    if (!isDirty || window.confirm(LEAVE_QUESTION)) onClose();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      className="equipment-dialog"
      onCancel={(event) => {
        event.preventDefault();
        requestClose();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        // Sonst schließt der Browser beim zweiten Mal ohne Rückfrage.
        event.preventDefault();
        requestClose();
      }}
    >
      <div style={{ ...ROW_STYLE, justifyContent: "space-between", flexWrap: "nowrap", marginBottom: 16 }}>
        <h2 id={titleId} style={{ ...HEADING_STYLE, fontSize: "1.1rem", margin: 0 }}>
          {title}
        </h2>
        <button type="button" onClick={requestClose} style={GHOST_BUTTON_STYLE}>
          Schließen
        </button>
      </div>
      {children(requestClose)}
    </dialog>
  );
}
