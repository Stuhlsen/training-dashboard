/* Wer sieht den Ausrüstungs-Tab? (Fahrplan 35 E4) Nur der Athlet selbst, nie
   der Trainer, der einen Athleten geöffnet hat. Navigation und Seite fragen
   beide hier. Die Daten selbst schützt die RLS. */

import { useAthleteSports } from "../api/hooks/useAthleteSports";
import { useIsSelfAthlete } from "../api/hooks/useWriteAuthorization";

export function useEquipmentAccess(athleteId: string): { canSee: boolean; isLoading: boolean } {
  const { isSelf, isLoading } = useIsSelfAthlete(athleteId);
  const sports = useAthleteSports(athleteId);
  return { canSee: isSelf && (sports.includes("ride") || sports.includes("run")), isLoading };
}
