/* Wartungsintervalle an Teilen und Schuhen (Migration 0086, Fahrplan 35 V1).
   Nur der Athlet selbst (und Admin) liest und schreibt — RLS. */

import { supabase, getAuthedClient } from "./client";
import type { Result, ResultError } from "../types";

export type IntervalBasis = "km" | "days" | "hours";

export interface EquipmentInterval {
  id: string;
  equipmentId: string;
  profileId: string;
  task: string;
  taskLabel: string | null;
  basis: IntervalBasis;
  value: number;
  postponedUntil: string | null;
  postponedExtraKm: number | null;
  postponedAt: string | null;
  source: "default" | "custom";
}

export interface IntervalInput {
  equipmentId: string;
  task: string;
  taskLabel?: string | null;
  basis: IntervalBasis;
  value: number;
  source?: "default" | "custom";
}

export interface IntervalPatch extends Partial<Omit<IntervalInput, "equipmentId">> {
  postponedUntil?: string | null;
  postponedExtraKm?: number | null;
  postponedAt?: string | null;
}

interface IntervalRow {
  id: string;
  equipment_id: string;
  profile_id: string;
  task: string;
  task_label: string | null;
  basis: IntervalBasis;
  value: number;
  postponed_until: string | null;
  postponed_extra_km: number | null;
  postponed_at: string | null;
  source: "default" | "custom";
}

const COLUMNS =
  "id, equipment_id, profile_id, task, task_label, basis, value, postponed_until, postponed_extra_km, postponed_at, source";

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

function toInterval(row: IntervalRow): EquipmentInterval {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    profileId: row.profile_id,
    task: row.task,
    taskLabel: row.task_label,
    basis: row.basis,
    value: row.value,
    postponedUntil: row.postponed_until,
    postponedExtraKm: row.postponed_extra_km,
    postponedAt: row.postponed_at,
    source: row.source,
  };
}

function toRow(input: IntervalPatch): Record<string, unknown> {
  const row = {
    task: input.task,
    task_label: input.taskLabel,
    basis: input.basis,
    value: input.value,
    source: input.source,
    postponed_until: input.postponedUntil,
    postponed_extra_km: input.postponedExtraKm,
    postponed_at: input.postponedAt,
  };
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== undefined));
}

/** Jede Zeile mit allen Spalten: fehlt eine nur in einigen Zeilen, schreibt
 *  supabase-js dort null statt des Standardwerts der Datenbank. */
const toInsertRow = (profileId: string, input: IntervalInput) => ({
  profile_id: profileId,
  equipment_id: input.equipmentId,
  task: input.task,
  task_label: input.taskLabel ?? null,
  basis: input.basis,
  value: input.value,
  source: input.source ?? "default",
});

/** Alle Intervalle eines Profils. */
export async function getIntervals(profileId: string): Promise<Result<{ intervals: EquipmentInterval[] }>> {
  if (!profileId) return { ok: true, intervals: [] };
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("equipment_intervals")
    .select(COLUMNS)
    .eq("profile_id", profileId)
    .order("created_at", { ascending: true });
  if (error) return fail(error.message);
  return { ok: true, intervals: ((data as IntervalRow[]) ?? []).map(toInterval) };
}

/** Legt mehrere Intervalle an — alle oder keines (ein Insert). */
export async function createIntervals(
  profileId: string,
  inputs: IntervalInput[],
): Promise<Result<{ intervals: EquipmentInterval[] }>> {
  if (inputs.length === 0) return { ok: true, intervals: [] };
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment_intervals")
    .insert(inputs.map((input) => toInsertRow(profileId, input)))
    .select(COLUMNS);
  if (error) return fail(error.message);
  return { ok: true, intervals: ((data as IntervalRow[]) ?? []).map(toInterval) };
}

/** Ändert ein Intervall, auch zum Verschieben. */
export async function updateInterval(
  intervalId: string,
  patch: IntervalPatch,
): Promise<Result<{ interval: EquipmentInterval }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment_intervals")
    .update(toRow(patch))
    .eq("id", intervalId)
    .select(COLUMNS)
    .single<IntervalRow>();
  if (error || !data) return fail(error?.message || "Fehler beim Aktualisieren");
  return { ok: true, interval: toInterval(data) };
}

export async function deleteInterval(intervalId: string): Promise<Result<{ deletedId: string }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { error } = await client.from("equipment_intervals").delete().eq("id", intervalId);
  if (error) return fail(error.message);
  return { ok: true, deletedId: intervalId };
}
