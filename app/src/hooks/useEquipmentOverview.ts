/* Eigene Ausrüstung samt Wartungsstand (Fahrplan 35 E4). Tab und Status-Punkt
   in der Navigation lesen beide hier, damit sie nie Verschiedenes zeigen.
   Nur in der eigenen Ansicht einsetzen: geladen wird die Ausrüstung des
   eingeloggten Users, die Fahrten kommen vom angezeigten Athleten. */

import { useMemo } from "react";
import { useOwnEquipment } from "../api/hooks/useEquipment";
import { useOwnIntervals, useOwnServiceLog } from "../api/hooks/useEquipmentCare";
import { useOwnRideEquipment } from "../api/hooks/useRideEquipment";
import { useRides } from "../api/hooks/useRides";
import { evaluateEquipment } from "../core/equipment-overview.js";
import { localISODate } from "../core/format.js";
import type { Ride } from "../types.js";

export function useEquipmentOverview(athleteId: string) {
  const { equipment, isLoading: equipmentLoading, isError: equipmentError } = useOwnEquipment();
  const { intervals, isLoading: intervalsLoading, isError: intervalsError } = useOwnIntervals();
  const { entries, isLoading: entriesLoading, isError: entriesError } = useOwnServiceLog();
  const { overrides, isLoading: overridesLoading, isError: overridesError } = useOwnRideEquipment();
  const ridesQuery = useRides(athleteId);
  // Alle Sportarten: die Schuhe brauchen die Läufe, die Fahrt-Schlüssel die ganze Liste.
  const rides = (ridesQuery.data?.ridesAll as Ride[] | undefined) ?? null;
  const todayISO = localISODate();

  const overview = useMemo(
    () => evaluateEquipment({ equipment, intervals, entries, rides, overrides, todayISO }),
    [equipment, intervals, entries, rides, overrides, todayISO],
  );
  return {
    ...overview,
    equipment,
    intervals,
    entries,
    rides,
    overrides,
    todayISO,
    isLoading: equipmentLoading || intervalsLoading || entriesLoading || overridesLoading,
    isError: equipmentError || intervalsError || entriesError || overridesError,
    ridesLoading: ridesQuery.isLoading,
  };
}
