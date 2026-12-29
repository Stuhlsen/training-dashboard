/* ============================================================
   API/HOOKS/USESERVICEBOOK.TS — Servicebuch schreiben (Fahrplan 35 E5)

   Ein Tausch ändert drei Tabellen (Teile, Intervalle, Servicebuch), und
   PostgREST kennt keine Transaktion darüber. Darum führt jedes Eintragen
   einen Beleg (ServiceReceipt) über das, was es geändert hat. Derselbe Weg
   zurück dient bei einem Fehler und beim Knopf „Rückgängig".
   ============================================================ */

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createParts, deleteEquipment, updateEquipment, type Equipment, type PartInput } from "../supabase/equipment";
import { createIntervals, type IntervalInput } from "../supabase/equipment-intervals";
import {
  createServiceEntry,
  deleteServiceEntry,
  updateServiceEntry,
  voidServiceEntry,
  type ServiceEntryInput,
  type ServiceEntryPatch,
  type ServiceItemInput,
} from "../supabase/equipment-service-log";
import { qk } from "../keys";
import { catchResult, unwrap } from "../result";
import type { Result } from "../types";
import { useAuthUserId } from "./useSession";

type PartState = Pick<Equipment, "parentId" | "retiredAt">;

/** Ein Teil wechselt den Platz: Rad, Lager oder Archiv. */
export interface PartMove {
  partId: string;
  from: PartState;
  to: PartState;
}

export interface NewPart {
  part: PartInput;
  intervals: Array<Omit<IntervalInput, "equipmentId">>;
}

export interface SwapDraft {
  /** null = dort war nichts verbaut. */
  oldId: string | null;
  removedTo: "stock" | "archive" | null;
  /** null = es kommt nichts Neues hin. */
  installed: NewPart | { existingId: string } | null;
}

export interface ServiceDraft {
  entry: Omit<ServiceEntryInput, "items">;
  items: ServiceItemInput[];
  swaps: SwapDraft[];
  moves: PartMove[];
}

/** Was ein Eintrag geändert hat — genug, um es zurückzudrehen. */
export interface ServiceReceipt {
  entryId: string | null;
  createdIds: string[];
  moves: PartMove[];
}

const applyMove = ({ partId, to }: PartMove) => updateEquipment(partId, to);
const reverse = ({ partId, from, to }: PartMove): PartMove => ({ partId, from: to, to: from });
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Hängt Teile zurück und löscht neu Angelegtes. true = alles geklappt. */
async function rollBack({ createdIds, moves }: Pick<ServiceReceipt, "createdIds" | "moves">): Promise<boolean> {
  const moved = await Promise.all(moves.map((move) => applyMove(reverse(move))));
  const deleted = await Promise.all(createdIds.map((id) => deleteEquipment(id)));
  return [...moved, ...deleted].every((result) => result.ok);
}

async function rollBackAndThrow(receipt: Pick<ServiceReceipt, "createdIds" | "moves">, error: unknown): Promise<never> {
  if (await rollBack(receipt)) throw error;
  throw new Error(`${messageOf(error)} — ein Teil davon ist stehen geblieben, bitte die Liste prüfen`, { cause: error });
}

export async function saveService(userId: string, draft: ServiceDraft): Promise<ServiceReceipt> {
  const createdIds: string[] = [];
  const done: PartMove[] = [];
  try {
    const swapItems: ServiceItemInput[] = [];
    for (const { oldId, removedTo, installed } of draft.swaps) {
      let installedId: string | null = null;
      if (installed && "part" in installed) {
        installedId = unwrap(await createParts(userId, [installed.part])).parts[0].id;
        createdIds.push(installedId);
        unwrap(
          await createIntervals(userId, installed.intervals.map((interval) => ({ ...interval, equipmentId: installedId! }))),
        );
      } else if (installed) {
        installedId = installed.existingId;
      }
      swapItems.push({ equipmentId: oldId, task: "replace", removedTo, installedId });
    }
    for (const move of draft.moves) {
      unwrap(await applyMove(move));
      done.push(move);
    }
    const { entry } = unwrap(await createServiceEntry(userId, { ...draft.entry, items: [...draft.items, ...swapItems] }));
    return { entryId: entry.id, createdIds, moves: done };
  } catch (error) {
    return rollBackAndThrow({ createdIds, moves: done }, error);
  }
}

/** Direkt nach dem Eintragen: als wäre nichts gewesen. */
export async function undoService(receipt: ServiceReceipt): Promise<void> {
  if (receipt.entryId) unwrap(await deleteServiceEntry(receipt.entryId));
  if (!(await rollBack(receipt))) {
    throw new Error("Der Eintrag ist weg, aber nicht alle Teile sind zurück. Bitte die Liste prüfen");
  }
}

/** Später: Der Eintrag bleibt sichtbar, zählt aber nicht mehr. */
export async function cancelService(entryId: string, moves: PartMove[], nowISO: string): Promise<void> {
  const done: PartMove[] = [];
  try {
    for (const move of moves) {
      unwrap(await applyMove(move));
      done.push(move);
    }
    unwrap(await voidServiceEntry(entryId, nowISO));
  } catch (error) {
    await rollBackAndThrow({ createdIds: [], moves: done }, error);
  }
}

const NOT_LOGGED_IN = { code: "UNKNOWN" as const, message: "Nicht eingeloggt" };

export function useServiceBook() {
  const userId = useAuthUserId();
  const queryClient = useQueryClient();
  const { mutateAsync } = useMutation({
    mutationFn: (write: () => Promise<unknown>) => write(),
    onSettled: () =>
      Promise.all(
        [qk.equipment, qk.equipmentIntervals, qk.equipmentServiceLog].map((key) =>
          queryClient.invalidateQueries({ queryKey: key(userId ?? "anonymous") }),
        ),
      ),
  });
  const run = async <T extends object>(write: (userId: string) => Promise<T | void>): Promise<Result<T>> => {
    if (!userId) return { ok: false, error: NOT_LOGGED_IN };
    return catchResult(async () => ((await mutateAsync(() => write(userId))) ?? {}) as T);
  };
  return {
    save: (draft: ServiceDraft) => run(async (id) => ({ receipt: await saveService(id, draft) })),
    undo: (receipt: ServiceReceipt): Promise<Result> => run(() => undoService(receipt)),
    cancel: (entryId: string, moves: PartMove[]): Promise<Result> =>
      run(() => cancelService(entryId, moves, new Date().toISOString())),
    update: (entryId: string, patch: ServiceEntryPatch): Promise<Result> =>
      run(async () => void unwrap(await updateServiceEntry(entryId, patch))),
  };
}
