/* Rad oder Schuh je Fahrt im eigenen Fahrtenbuch (Fahrplan 35 E6). In fremden
   Fahrtenbüchern bleibt die Spalte weg: dort lägen eigene Räder neben
   fremden Fahrten. */

import { useMemo, useState } from "react";
import { useOwnEquipment } from "../../api/hooks/useEquipment";
import { useOwnRideEquipment } from "../../api/hooks/useRideEquipment";
import { useEquipmentAccess } from "../../hooks/useEquipmentAccess";
import { equipmentChoice, type EquipmentChoice, type KeyedRide } from "./logbook-view-model";

export interface LogbookEquipment {
  /** Sportart der Spalte; null = keine Spalte. */
  sport: "ride" | "run" | null;
  message: string | null;
  choiceFor: (ride: KeyedRide) => EquipmentChoice | null;
  /** null = wieder zum Standard. */
  assign: (rideKey: string, equipmentId: string | null) => Promise<void>;
}

export function useLogbookEquipment(athleteId: string, sport: string): LogbookEquipment {
  const { canSee } = useEquipmentAccess(athleteId);
  const { equipment, isError: equipmentError } = useOwnEquipment();
  const { overrides, isLoading, isError: overridesError, assign } = useOwnRideEquipment();
  // Einmal aussieben statt je Zeile: Teile lassen sich keiner Fahrt zuordnen.
  const ridden = useMemo(() => equipment.filter(({ kind }) => kind !== "part"), [equipment]);
  const [error, setError] = useState<string | null>(null);

  const shown = canSee && (sport === "ride" || sport === "run") ? sport : null;
  const isBroken = equipmentError || overridesError;
  const hasEquipment = ridden.some(({ kind }) => (kind === "shoe") === (shown === "run"));
  const loadMessage =
    shown === "run"
      ? "Welcher Lauf zu welchen Schuhen gehört, lädt gerade nicht."
      : "Welche Fahrt zu welchem Rad gehört, lädt gerade nicht.";

  return {
    sport: hasEquipment && !isLoading && !isBroken ? shown : null,
    message: shown && isBroken ? loadMessage : shown && error,
    choiceFor: (ride) => equipmentChoice(ride, ridden, overrides),
    assign: async (rideKey, equipmentId) => {
      setError(null);
      const result = await assign(rideKey, equipmentId);
      if (!result.ok) setError(`Das Umhängen hat nicht geklappt: ${result.error.message}`);
    },
  };
}
