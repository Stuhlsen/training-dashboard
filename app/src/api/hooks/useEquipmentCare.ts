/* ============================================================
   API/HOOKS/USEEQUIPMENTCARE.TS — Wartung der eigenen Ausrüstung
   (Fahrplan 35 E4): Intervalle, Servicebuch (nur lesen, Schreiben folgt
   in E5), Teile-Liste und das Anlegen über mehrere Tabellen hinweg.
   ============================================================ */

import { useCallback } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createEquipment,
  createParts,
  deleteEquipment,
  getPlaceholderParts,
  linkToCatalog,
  moveParts,
  updateEquipment,
  type Equipment,
  type EquipmentInput,
  type PartInput,
  type PartPlacement,
} from "../supabase/equipment";
import {
  createIntervals,
  deleteInterval,
  getIntervals,
  updateInterval,
  type EquipmentInterval,
  type IntervalInput,
  type IntervalPatch,
} from "../supabase/equipment-intervals";
import { getServiceLog, type ServiceEntry } from "../supabase/equipment-service-log";
import { ensureCatalogPart, getCatalogParts, type CatalogPart } from "../supabase/part-catalog";
import { qk } from "../keys";
import { catchResult, unwrap } from "../result";
import type { Result } from "../types";
import { useAuthUserId } from "./useSession";

const NOT_LOGGED_IN = { code: "UNKNOWN" as const, message: "Nicht eingeloggt" };
const EMPTY_INTERVALS: EquipmentInterval[] = [];
const EMPTY_ENTRIES: ServiceEntry[] = [];
const EMPTY_CATALOG: CatalogPart[] = [];
const EMPTY_PARTS: Equipment[] = [];

export function useOwnIntervals() {
  const userId = useAuthUserId();
  const queryClient = useQueryClient();
  const key = qk.equipmentIntervals(userId ?? "anonymous");
  const query = useQuery({
    queryKey: key,
    enabled: !!userId,
    queryFn: async () => unwrap(await getIntervals(userId!)).intervals,
  });

  const mutation = useMutation({
    mutationFn: (write: () => Promise<unknown>) => write(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  const { mutateAsync } = mutation;
  const run = useCallback(
    async (write: () => Promise<unknown>): Promise<Result> => {
      if (!userId) return { ok: false, error: NOT_LOGGED_IN };
      return catchResult(async () => {
        await mutateAsync(write);
        return {};
      });
    },
    [mutateAsync, userId],
  );

  return {
    intervals: query.data ?? EMPTY_INTERVALS,
    isLoading: query.isLoading,
    isError: query.isError,
    create: (input: IntervalInput) => run(async () => unwrap(await createIntervals(userId!, [input]))),
    update: (id: string, patch: IntervalPatch) => run(async () => unwrap(await updateInterval(id, patch))),
    remove: (id: string) => run(async () => unwrap(await deleteInterval(id))),
  };
}

export function useOwnServiceLog() {
  const userId = useAuthUserId();
  const query = useQuery({
    queryKey: qk.equipmentServiceLog(userId ?? "anonymous"),
    enabled: !!userId,
    queryFn: async () => unwrap(await getServiceLog(userId!)).entries,
  });
  return { entries: query.data ?? EMPTY_ENTRIES, isLoading: query.isLoading, isError: query.isError };
}

/** Einträge der gemeinsamen Teile-Liste zu einer Teile-Art. */
export function useCatalogParts(partType: string | null) {
  const userId = useAuthUserId();
  const query = useQuery({
    queryKey: qk.partCatalog(partType ?? ""),
    enabled: !!userId && !!partType,
    staleTime: 5 * 60_000,
    queryFn: async () => unwrap(await getCatalogParts(partType!)).parts,
  });
  return { parts: query.data ?? EMPTY_CATALOG, isLoading: query.isLoading, isError: query.isError };
}

/** Teil samt Wartungsplan; das Gerät dazu setzt saveEquipmentSetup ein. */
export interface PartDraft extends Omit<PartInput, "parentId"> {
  intervals: Array<Omit<IntervalInput, "equipmentId">>;
}

export interface EquipmentSetup {
  /** null = Gerät neu anlegen, sonst dieses ändern. */
  deviceId: string | null;
  /** Fehlt sie, bleibt das Gerät, wie es ist (nur Teile dazu). */
  device?: EquipmentInput;
  parts: PartDraft[];
  /** Schon verbaute Teile „seit Kauf": ziehen mit, wenn sich Kaufdatum oder
   *  Start-km des Geräts ändern. */
  follow?: { partIds: string[]; from: PartPlacement; to: PartPlacement };
}

async function insertParts(userId: string, deviceId: string, drafts: PartDraft[], created: string[]): Promise<void> {
  const inputs = drafts.map(({ intervals: _intervals, ...part }) => ({ ...part, parentId: deviceId }));
  const { parts } = unwrap(await createParts(userId, inputs));
  created.push(...parts.map((part) => part.id));
  // Je Art höchstens ein Teil mit Plan; über die Reihenfolge der Antwort
  // zuzuordnen wäre nicht zugesichert.
  const intervals = drafts.flatMap((draft) => {
    const part = parts.find((p) => p.partType === draft.partType && p.name === draft.name.trim());
    if (!part && draft.intervals.length > 0) throw new Error(`${draft.name}: Teil nicht angelegt`);
    return draft.intervals.map((interval) => ({ ...interval, equipmentId: part!.id }));
  });
  unwrap(await createIntervals(userId, intervals));
}

/** Gerät, Teile und Intervalle liegen in zwei Tabellen, eine gemeinsame
 *  Transaktion gibt es nicht. Scheitert ein Schritt, wird das neu Angelegte
 *  wieder gelöscht, damit ein zweiter Versuch nichts doppelt anlegt. */
export async function saveEquipmentSetup(userId: string, setup: EquipmentSetup): Promise<{ deviceId: string }> {
  const created: string[] = [];
  const { follow } = setup;
  let hasMoved = false;
  try {
    let deviceId = setup.deviceId;
    if (!deviceId) {
      if (!setup.device) throw new Error("Gerät fehlt");
      deviceId = unwrap(await createEquipment(userId, setup.device)).equipment.id;
      created.push(deviceId);
    }
    await insertParts(userId, deviceId, setup.parts, created);
    if (follow) {
      unwrap(await moveParts(follow.partIds, follow.to));
      hasMoved = true;
    }
    // Erst zum Schluss: ein bestehendes Gerät ließe sich nicht zurückdrehen.
    if (setup.deviceId && setup.device) unwrap(await updateEquipment(setup.deviceId, setup.device));
    return { deviceId };
  } catch (error) {
    const undone: Result[] = await Promise.all([
      ...created.map((id) => deleteEquipment(id)),
      ...(hasMoved && follow ? [moveParts(follow.partIds, follow.from)] : []),
    ]);
    if (undone.every((result) => result.ok)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message} — ein Teil davon ist stehen geblieben, bitte die Liste prüfen`, { cause: error });
  }
}

/** Nur ein Standard je Gruppe ist erlaubt (eindeutiger Index): erst das alte
 *  abwählen. Klappt das neue nicht, kommt das alte zurück. */
export async function switchDefault(fromId: string | null, toId: string): Promise<void> {
  if (fromId) unwrap(await updateEquipment(fromId, { isDefault: false }));
  const result = await updateEquipment(toId, { isDefault: true });
  if (!result.ok && fromId) await updateEquipment(fromId, { isDefault: true });
  unwrap(result);
}

export function useEquipmentSetup() {
  const userId = useAuthUserId();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (write: () => Promise<unknown>) => write(),
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.equipment(userId ?? "anonymous") }),
        queryClient.invalidateQueries({ queryKey: qk.equipmentIntervals(userId ?? "anonymous") }),
        queryClient.invalidateQueries({ queryKey: ["bikes-public"] }),
      ]),
  });
  const { mutateAsync } = mutation;
  const run = async (write: () => Promise<unknown>): Promise<Result> => {
    if (!userId) return { ok: false, error: NOT_LOGGED_IN };
    return catchResult(async () => {
      await mutateAsync(write);
      return {};
    });
  };
  return {
    save: (setup: EquipmentSetup) => run(() => saveEquipmentSetup(userId!, setup)),
    makeDefault: (fromId: string | null, toId: string) => run(() => switchDefault(fromId, toId)),
  };
}

/** Admin: Platzhalter aller Athleten und das Aufnehmen in die Liste. */
export function usePlaceholderParts(enabled: boolean) {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: qk.placeholderParts(),
    enabled,
    queryFn: async () => unwrap(await getPlaceholderParts()).parts,
  });
  const mutation = useMutation({
    mutationFn: async (parts: Equipment[]) => {
      const [{ partType, brand, model, variant }] = parts;
      const { part } = unwrap(
        await ensureCatalogPart({ partType: partType!, brand: brand!, model: model!, variant }),
      );
      unwrap(await linkToCatalog(parts.map((p) => p.id), part.id));
    },
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.placeholderParts() }),
        queryClient.invalidateQueries({ queryKey: ["part-catalog"] }),
        queryClient.invalidateQueries({ queryKey: ["equipment"] }),
      ]),
  });
  const { mutateAsync, isPending } = mutation;
  return {
    parts: query.data ?? EMPTY_PARTS,
    isError: query.isError,
    isPending,
    adopt: (parts: Equipment[]): Promise<Result> =>
      catchResult(async () => {
        await mutateAsync(parts);
        return {};
      }),
  };
}
