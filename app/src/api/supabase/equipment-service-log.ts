/* Servicebuch: ein Vorgang (equipment_service_log) mit seinen Positionen
   (equipment_service_items) — Migration 0086, Fahrplan 35 V1.
   Nur der Athlet selbst (und Admin) liest und schreibt — RLS.
   Ein Tausch ist eine Position mit task "replace": equipmentId = altes Teil,
   installedId = neues Teil, removedTo = Lager oder Archiv. */

import { supabase, getAuthedClient } from "./client";
import type { Result, ResultError } from "../types";

export type ServiceEntryKind = "care" | "swap" | "workshop";

export interface ServiceItemInput {
  equipmentId?: string | null;
  task: string;
  resetsIntervalId?: string | null;
  removedTo?: "stock" | "archive" | null;
  installedId?: string | null;
}

export interface ServiceItem extends Required<ServiceItemInput> {
  id: string;
}

export interface ServiceEntryInput {
  bikeId?: string | null;
  servicedOn: string;
  odometerKm?: number | null;
  entryKind: ServiceEntryKind;
  workshopName?: string | null;
  costCents?: number | null;
  note?: string | null;
  items: ServiceItemInput[];
}

export interface ServiceEntry extends Required<Omit<ServiceEntryInput, "items">> {
  id: string;
  profileId: string;
  origin: "self" | "workshop";
  voidedAt: string | null;
  createdAt: string;
  items: ServiceItem[];
}

interface ItemRow {
  id: string;
  equipment_id: string | null;
  task: string;
  resets_interval_id: string | null;
  removed_to: "stock" | "archive" | null;
  installed_id: string | null;
}

interface LogRow {
  id: string;
  profile_id: string;
  bike_id: string | null;
  serviced_on: string;
  odometer_km: number | null;
  entry_kind: ServiceEntryKind;
  workshop_name: string | null;
  cost_cents: number | null;
  note: string | null;
  origin: "self" | "workshop";
  voided_at: string | null;
  created_at: string;
}

const ITEM_COLUMNS = "id, equipment_id, task, resets_interval_id, removed_to, installed_id";
const LOG_COLUMNS =
  "id, profile_id, bike_id, serviced_on, odometer_km, entry_kind, workshop_name, cost_cents, note, origin, voided_at, created_at";

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

function toItem(row: ItemRow): ServiceItem {
  return {
    id: row.id,
    equipmentId: row.equipment_id,
    task: row.task,
    resetsIntervalId: row.resets_interval_id,
    removedTo: row.removed_to,
    installedId: row.installed_id,
  };
}

function toEntry(row: LogRow, items: ItemRow[]): ServiceEntry {
  return {
    id: row.id,
    profileId: row.profile_id,
    bikeId: row.bike_id,
    servicedOn: row.serviced_on,
    odometerKm: row.odometer_km,
    entryKind: row.entry_kind,
    workshopName: row.workshop_name,
    costCents: row.cost_cents,
    note: row.note,
    origin: row.origin,
    voidedAt: row.voided_at,
    createdAt: row.created_at,
    items: items.map(toItem),
  };
}

/** Alle Vorgänge eines Profils (auch stornierte), neueste zuerst. */
export async function getServiceLog(profileId: string): Promise<Result<{ entries: ServiceEntry[] }>> {
  if (!profileId) return { ok: true, entries: [] };
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("equipment_service_log")
    .select(`${LOG_COLUMNS}, equipment_service_items (${ITEM_COLUMNS})`)
    .eq("profile_id", profileId)
    .order("serviced_on", { ascending: false });
  if (error) return fail(error.message);
  const rows = (data as unknown as Array<LogRow & { equipment_service_items: ItemRow[] }>) ?? [];
  return { ok: true, entries: rows.map((row) => toEntry(row, row.equipment_service_items ?? [])) };
}

/**
 * Legt einen Vorgang mit Positionen an. PostgREST kennt keine Transaktion
 * über zwei Tabellen: scheitern die Positionen, wird der leere Vorgang
 * wieder gelöscht, damit kein Eintrag ohne Inhalt stehen bleibt.
 */
export async function createServiceEntry(
  profileId: string,
  input: ServiceEntryInput,
): Promise<Result<{ entry: ServiceEntry }>> {
  if (input.items.length === 0) {
    return { ok: false, error: { code: "VALIDATION", message: "Bitte mindestens eine Arbeit auswählen" } };
  }
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data: log, error: logError } = await client
    .from("equipment_service_log")
    .insert({
      profile_id: profileId,
      bike_id: input.bikeId ?? null,
      serviced_on: input.servicedOn,
      odometer_km: input.odometerKm ?? null,
      entry_kind: input.entryKind,
      workshop_name: input.workshopName?.trim() || null,
      cost_cents: input.costCents ?? null,
      note: input.note?.trim() || null,
    })
    .select(LOG_COLUMNS)
    .single<LogRow>();
  if (logError || !log) return fail(logError?.message || "Fehler beim Speichern");

  const { data: items, error: itemError } = await client
    .from("equipment_service_items")
    .insert(
      input.items.map((item) => ({
        log_id: log.id,
        profile_id: profileId,
        equipment_id: item.equipmentId ?? null,
        task: item.task,
        resets_interval_id: item.resetsIntervalId ?? null,
        removed_to: item.removedTo ?? null,
        installed_id: item.installedId ?? null,
      })),
    )
    .select(ITEM_COLUMNS);
  if (itemError) {
    const { error: undoError } = await client.from("equipment_service_log").delete().eq("id", log.id);
    return fail(undoError ? `${itemError.message} — ein leerer Eintrag ist stehen geblieben` : itemError.message);
  }
  return { ok: true, entry: toEntry(log, (items as ItemRow[]) ?? []) };
}

/** Storniert einen Vorgang. Er bleibt in der Historie, zählt aber nicht mehr. */
export async function voidServiceEntry(entryId: string, voidedAt: string): Promise<Result<{ voidedId: string }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment_service_log")
    .update({ voided_at: voidedAt })
    .eq("id", entryId)
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail(error?.message || "Eintrag nicht gefunden");
  return { ok: true, voidedId: entryId };
}

export type ServiceEntryPatch = Required<
  Pick<ServiceEntryInput, "servicedOn" | "odometerKm" | "workshopName" | "costCents" | "note">
>;

/** Ändert die Angaben zum Vorgang. Die Arbeiten selbst bleiben: wer sich dort
 *  vertan hat, storniert und trägt neu ein. */
export async function updateServiceEntry(entryId: string, patch: ServiceEntryPatch): Promise<Result<{ updatedId: string }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment_service_log")
    .update({
      serviced_on: patch.servicedOn,
      odometer_km: patch.odometerKm,
      workshop_name: patch.workshopName?.trim() || null,
      cost_cents: patch.costCents,
      note: patch.note?.trim() || null,
    })
    .eq("id", entryId)
    .select("id")
    .single<{ id: string }>();
  if (error || !data) return fail(error?.message || "Eintrag nicht gefunden");
  return { ok: true, updatedId: entryId };
}

/** Löscht einen Vorgang samt Positionen — nur für „Rückgängig" direkt nach
 *  dem Eintragen. Später wird storniert. */
export async function deleteServiceEntry(entryId: string): Promise<Result<{ deletedId: string }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { error } = await client.from("equipment_service_log").delete().eq("id", entryId);
  return error ? fail(error.message) : { ok: true, deletedId: entryId };
}
