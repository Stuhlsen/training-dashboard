/* Fahrten, die von Hand einem anderen Rad, einer Rolle oder einem Schuh
   zugeordnet sind (Tabelle ride_equipment, Migration 0086, Fahrplan 35 E6).
   Ohne Zeile zählt eine Fahrt zum Standard. Nur der Athlet selbst (und Admin)
   liest und schreibt — RLS. */

import { supabase, getAuthedClient } from "./client";
import type { Result, ResultError } from "../types";

/** Fahrt-Schlüssel (`withRideKeys()`) → Ausrüstungs-ID. */
export type RideOverrides = Record<string, string>;

interface RideEquipmentRow {
  ride_key: string;
  equipment_id: string;
}

/** PostgREST liefert höchstens 1000 Zeilen je Antwort. */
const PAGE = 1000;

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

/** Alle Zuordnungen eines Profils. */
export async function getRideEquipment(profileId: string): Promise<Result<{ overrides: RideOverrides }>> {
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const rows: RideEquipmentRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await client
      .from("ride_equipment")
      .select("ride_key, equipment_id")
      .eq("profile_id", profileId)
      .order("ride_key", { ascending: true })
      .range(from, from + PAGE - 1)
      .returns<RideEquipmentRow[]>();
    if (error) return fail(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  return { ok: true, overrides: Object.fromEntries(rows.map((row) => [row.ride_key, row.equipment_id])) };
}

/** Ordnet eine Fahrt zu; eine frühere Zuordnung wird ersetzt. */
export async function setRideEquipment(profileId: string, rideKey: string, equipmentId: string): Promise<Result> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { error } = await client
    .from("ride_equipment")
    .upsert(
      { profile_id: profileId, ride_key: rideKey, equipment_id: equipmentId },
      { onConflict: "profile_id,ride_key" },
    );
  return error ? fail(error.message) : { ok: true };
}

/** Nimmt die Zuordnung zurück: die Fahrt zählt wieder zum Standard. */
export async function clearRideEquipment(profileId: string, rideKey: string): Promise<Result> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { error } = await client.from("ride_equipment").delete().eq("profile_id", profileId).eq("ride_key", rideKey);
  return error ? fail(error.message) : { ok: true };
}
