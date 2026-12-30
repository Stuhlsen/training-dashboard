/* Eigene Fahrten von Hand einem Rad, einer Rolle oder einem Schuh zuordnen
   (Fahrplan 35 E6). Fahrtenbuch und Ausrüstungs-Tab lesen beide hier, damit
   die km nach dem Umhängen sofort überall stimmen. */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { clearRideEquipment, getRideEquipment, setRideEquipment, type RideOverrides } from "../supabase/ride-equipment";
import { qk } from "../keys";
import { catchResult, unwrap } from "../result";
import type { Result } from "../types";
import { useAuthUserId } from "./useSession";

const NO_OVERRIDES: RideOverrides = {};

interface Assignment {
  rideKey: string;
  equipmentId: string | null;
}

const withAssignment = (overrides: RideOverrides, { rideKey, equipmentId }: Assignment): RideOverrides => {
  const others = Object.fromEntries(Object.entries(overrides).filter(([key]) => key !== rideKey));
  return equipmentId ? { ...others, [rideKey]: equipmentId } : others;
};

export function useOwnRideEquipment() {
  const userId = useAuthUserId();
  const queryClient = useQueryClient();
  const key = qk.rideEquipment(userId ?? "anonymous");
  const query = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => unwrap(await getRideEquipment(userId!)).overrides,
  });

  const { mutateAsync } = useMutation({
    mutationFn: async ({ rideKey, equipmentId }: Assignment) =>
      unwrap(
        equipmentId
          ? await setRideEquipment(userId!, rideKey, equipmentId)
          : await clearRideEquipment(userId!, rideKey),
      ),
    onSuccess: async (_result, assignment) => {
      // Ein Nachladen, das vor dem Speichern begann, brächte den alten Stand zurück.
      await queryClient.cancelQueries({ queryKey: key });
      queryClient.setQueryData<RideOverrides>(key, (overrides) => withAssignment(overrides ?? NO_OVERRIDES, assignment));
    },
  });

  /** `null` = wieder zum Standard. */
  const assign = useCallback(
    async (rideKey: string, equipmentId: string | null): Promise<Result> => {
      if (!userId) return { ok: false, error: { code: "UNKNOWN", message: "Nicht eingeloggt" } };
      return catchResult(async () => {
        await mutateAsync({ rideKey, equipmentId });
        return {};
      });
    },
    [mutateAsync, userId],
  );

  return {
    overrides: query.data ?? NO_OVERRIDES,
    isLoading: query.isLoading,
    isError: query.isError,
    assign,
  };
}
