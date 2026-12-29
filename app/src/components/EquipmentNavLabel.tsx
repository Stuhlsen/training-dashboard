import { useEquipmentOverview } from "../hooks/useEquipmentOverview";

/** Menü-Text „Ausrüstung" mit Punkt, sobald etwas (bald) fällig ist. Eigene
 *  Komponente, damit nur geladen wird, wenn der Eintrag überhaupt da ist. */
export function EquipmentNavLabel({ athleteId }: { athleteId: string }) {
  const { dueCount, soonCount } = useEquipmentOverview(athleteId);
  const hint = dueCount > 0 ? "Wartung fällig" : soonCount > 0 ? "Wartung bald fällig" : null;
  return (
    <>
      Ausrüstung
      {hint && (
        <span
          role="img"
          aria-label={hint}
          title={hint}
          style={{
            display: "inline-block",
            width: 8,
            height: 8,
            marginLeft: 7,
            borderRadius: "50%",
            background: dueCount > 0 ? "var(--danger)" : "var(--warn)",
          }}
        />
      )}
    </>
  );
}
