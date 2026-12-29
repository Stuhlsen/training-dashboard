/* ============================================================
   API/HOOKS/USEEQUIPMENT.TS — Ausrüstung (Fahrplan 35 E1)

   Zwei getrennte Lesepfade:
   - useOwnEquipment() / useOwnBikes(): volle Zeilen, nur für den
     eingeloggten User selbst. useOwnBikes() ist die schmale Rad-Sicht
     darauf (Settings, BikesSection.tsx), gleicher Cache.
   - useBikesPublic(athleteId): Sicht equipment_public ohne private
     Felder, für einen BELIEBIGEN Athleten — Bike-Fit-Tab.
   ============================================================ */

import { useCallback, useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createEquipment,
  deleteEquipment,
  getBikesPublic,
  getEquipment,
  updateEquipment,
  type Bike,
  type BikeInput,
  type Equipment,
  type EquipmentInput,
  type PublicBike,
} from "../supabase/equipment";
import { useAuthUserId } from "./useSession";
import { fetchAthleteProfileId } from "./useAthleteProfileId";
import { qk } from "../keys";
import { catchResult, unwrap } from "../result";
import type { Result } from "../types";

const NOT_LOGGED_IN = { code: "UNKNOWN" as const, message: "Nicht eingeloggt" };
const EMPTY_EQUIPMENT: Equipment[] = [];
const EMPTY_PUBLIC_BIKES: PublicBike[] = [];

/** Rad-Zeile mit Typ; ohne Typ gilt "road" wie in der öffentlichen Sicht. */
const toBike = (item: Equipment): Bike => ({ ...item, kind: "bike", bikeType: item.bikeType ?? "road" });

export function useOwnEquipment() {
  const userId = useAuthUserId();
  const queryClient = useQueryClient();
  const key = qk.equipment(userId ?? "anonymous");

  const query = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => unwrap(await getEquipment(userId!)).equipment,
  });

  const createMutation = useMutation({
    mutationFn: async (input: EquipmentInput) => unwrap(await createEquipment(userId!, input)).equipment,
    onSuccess: (item) => {
      queryClient.setQueryData<Equipment[]>(key, (items) => [...(items ?? []), item]);
    },
  });
  const updateMutation = useMutation({
    mutationFn: async ({ id, input }: { id: string; input: Partial<EquipmentInput> }) =>
      unwrap(await updateEquipment(id, input)).equipment,
    onSuccess: (item) => {
      queryClient.setQueryData<Equipment[]>(key, (items) => (items ?? []).map((i) => (i.id === item.id ? item : i)));
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      unwrap(await deleteEquipment(id));
      return id;
    },
    // Neu laden statt nur entfernen: die DB löst dabei Verweise anderer Zeilen
    // (Teile wandern ins Lager, die Rolle verliert ihr montiertes Rad).
    onSuccess: (id) => {
      queryClient.setQueryData<Equipment[]>(key, (items) => (items ?? []).filter((i) => i.id !== id));
      return queryClient.invalidateQueries({ queryKey: key });
    },
  });

  const { mutateAsync: createAsync } = createMutation;
  const { mutateAsync: updateAsync } = updateMutation;
  const { mutateAsync: deleteAsync } = deleteMutation;

  const create = useCallback(
    async (input: EquipmentInput): Promise<Result<{ equipment: Equipment }>> => {
      if (!userId) return { ok: false, error: NOT_LOGGED_IN };
      return catchResult(async () => ({ equipment: await createAsync(input) }));
    },
    [createAsync, userId],
  );
  const update = useCallback(
    async (id: string, input: Partial<EquipmentInput>): Promise<Result<{ equipment: Equipment }>> => {
      if (!userId) return { ok: false, error: NOT_LOGGED_IN };
      return catchResult(async () => ({ equipment: await updateAsync({ id, input }) }));
    },
    [updateAsync, userId],
  );
  const remove = useCallback(
    async (id: string): Promise<Result<{ deletedId: string }>> => {
      if (!userId) return { ok: false, error: NOT_LOGGED_IN };
      return catchResult(async () => ({ deletedId: await deleteAsync(id) }));
    },
    [deleteAsync, userId],
  );

  return {
    equipment: query.data ?? EMPTY_EQUIPMENT,
    isLoading: query.isLoading,
    create,
    update,
    remove,
    isPending: createMutation.isPending || updateMutation.isPending || deleteMutation.isPending,
  };
}

/** Nur die Räder aus der eigenen Ausrüstung. */
export function useOwnBikes() {
  const { equipment, isLoading, create: createItem, update, remove, isPending } = useOwnEquipment();
  const bikes = useMemo(() => equipment.filter((item) => item.kind === "bike").map(toBike), [equipment]);
  const create = useCallback((input: BikeInput) => createItem({ ...input, kind: "bike" }), [createItem]);
  return { bikes, isLoading, create, update, remove, isPending };
}

export function useBikesPublic(athleteId: string) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: qk.bikesPublic(athleteId),
    queryFn: async (): Promise<PublicBike[]> => {
      const profileId = await fetchAthleteProfileId(queryClient, athleteId);
      if (!profileId) return [];
      return unwrap(await getBikesPublic(profileId)).bikes;
    },
  });
  return { bikes: query.data ?? EMPTY_PUBLIC_BIKES, isLoading: query.isLoading };
}
