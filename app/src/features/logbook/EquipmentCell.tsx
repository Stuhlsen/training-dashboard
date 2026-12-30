import { useState, type CSSProperties } from "react";
import type { EquipmentChoice } from "./logbook-view-model";

const SELECT_STYLE: CSSProperties = {
  maxWidth: 190,
  padding: "3px 6px",
  borderRadius: "var(--radius-sm)",
  border: "1px solid var(--hair)",
  background: "var(--glass-2)",
  color: "var(--ink)",
  fontFamily: "inherit",
  fontSize: ".72rem",
};

interface EquipmentCellProps {
  /** Vorgelesener Name der Auswahl, je Zeile verschieden. */
  label: string;
  choice: EquipmentChoice | null;
  /** null = wieder zum Standard. */
  onAssign: (equipmentId: string | null) => Promise<void>;
}

/** Womit gefahren? Eine Auswahl, sobald es mehr als eine Möglichkeit gibt. */
export function EquipmentCell({ label, choice, onAssign }: EquipmentCellProps) {
  const [pending, setPending] = useState<string | null>(null);
  if (!choice) return "–";
  if (choice.options.length === 1) return choice.options[0][1];

  const onChange = async (id: string) => {
    if (pending !== null) return;
    setPending(id);
    await onAssign(id === choice.defaultId ? null : id);
    setPending(null);
  };
  return (
    <select
      aria-label={label}
      // Nicht `disabled`: das nähme der Tastatur den Fokus weg.
      aria-busy={pending !== null}
      value={pending ?? choice.value}
      onChange={(event) => void onChange(event.target.value)}
      style={{ ...SELECT_STYLE, opacity: pending === null ? 1 : 0.6 }}
    >
      {choice.options.map(([id, text]) => (
        <option key={id} value={id}>
          {text}
        </option>
      ))}
    </select>
  );
}
