/* Ausrüstung: Räder, Rollen, Teile, Schuhe (Migration 0086, Fahrplan 35 V1).
   Nur der Athlet selbst (und Admin) liest und schreibt — RLS. Andere sehen
   allein die Räder über equipment_public (getBikesPublic). */

import { supabase, getAuthedClient } from "./client";
import type { Result, ResultError } from "../types";

export type BikeType = "road" | "gravel" | "tt" | "mtb";
export type EquipmentKind = "bike" | "smart_bike" | "trainer" | "part" | "shoe";

export interface Equipment {
  id: string;
  profileId: string;
  kind: EquipmentKind;
  /** Nur Teile: verbaut an; null = im Lager. */
  parentId: string | null;
  name: string;
  brand: string | null;
  model: string | null;
  variant: string | null;
  /** Eintrag der Teile-Liste; null bei einem Teil = Platzhalter. */
  catalogId: string | null;
  bikeType: BikeType | null;
  crankLengthMm: number | null;
  chainCare: "wax" | "oil" | null;
  tireSetup: "tubeless" | "tube" | null;
  shifting: "mechanical" | "electronic" | null;
  /** Nur Reifen: Art und Breite für das 3D-Rad (0087). */
  tireKind: "road" | "gravel" | null;
  tireWidthMm: number | null;
  notes: string | null;
  isDefault: boolean;
  trainerType: "direct_drive" | "wheel_on" | null;
  mountedBikeId: string | null;
  partType: string | null;
  installedAt: string | null;
  startKm: number;
  shoeCategory: "alltag" | "tempo" | "wettkampf" | "trail" | null;
  activeFrom: string | null;
  retiredAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** Schreibbare Felder; nicht gesetzte bleiben unverändert bzw. Standard. */
export type EquipmentInput = Pick<Equipment, "kind" | "name"> &
  Partial<Omit<Equipment, "id" | "profileId" | "kind" | "name" | "createdAt" | "updatedAt">>;

/** Ein neues Teil. Mit Marke/Modell, aber ohne catalogId = Platzhalter (V1b). */
export interface PartInput {
  parentId: string | null;
  partType: string;
  name: string;
  brand?: string | null;
  model?: string | null;
  variant?: string | null;
  catalogId?: string | null;
  installedAt: string | null;
  startKm: number;
  tireKind?: Equipment["tireKind"];
  tireWidthMm?: number | null;
}

/** Ein Rad mit gesetztem Typ. */
export type Bike = Equipment & { kind: "bike"; bikeType: BikeType };

/** Was andere Betrachter von einem Rad sehen (Sicht equipment_public):
 *  keine Notizen, kein Setup, keine Teile. */
export type PublicBike = Pick<Bike, "id" | "profileId" | "name" | "bikeType" | "crankLengthMm" | "createdAt" | "updatedAt">;

const COLUMN_BY_FIELD = {
  id: "id",
  profileId: "profile_id",
  kind: "kind",
  parentId: "parent_id",
  name: "name",
  brand: "brand",
  model: "model",
  variant: "variant",
  catalogId: "catalog_id",
  bikeType: "bike_type",
  crankLengthMm: "crank_length_mm",
  chainCare: "chain_care",
  tireSetup: "tire_setup",
  shifting: "shifting",
  tireKind: "tire_kind",
  tireWidthMm: "tire_width_mm",
  notes: "notes",
  isDefault: "is_default",
  trainerType: "trainer_type",
  mountedBikeId: "mounted_bike_id",
  partType: "part_type",
  installedAt: "installed_at",
  startKm: "start_km",
  shoeCategory: "shoe_category",
  activeFrom: "active_from",
  retiredAt: "retired_at",
  createdAt: "created_at",
  updatedAt: "updated_at",
} as const satisfies Record<keyof Equipment, string>;

type EquipmentRow = { [F in keyof Equipment as (typeof COLUMN_BY_FIELD)[F]]: Equipment[F] };
type PublicBikeRow = Pick<
  EquipmentRow,
  "id" | "profile_id" | "name" | "bike_type" | "crank_length_mm" | "created_at" | "updated_at"
>;

const FIELDS = Object.entries(COLUMN_BY_FIELD) as Array<[keyof Equipment, keyof EquipmentRow]>;
const COLUMNS = FIELDS.map(([, column]) => column).join(", ");

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

const toEquipment = (row: EquipmentRow): Equipment =>
  Object.fromEntries(FIELDS.map(([field, column]) => [field, row[column]])) as unknown as Equipment;

/** Nur gesetzte Felder; Texte getrimmt, leere Texte werden null. */
function toRow(input: Partial<EquipmentInput>): Record<string, unknown> {
  return Object.fromEntries(
    FIELDS.filter(([field]) => (input as Partial<Equipment>)[field] !== undefined).map(([field, column]) => {
      const value = (input as Partial<Equipment>)[field];
      return [column, typeof value === "string" ? value.trim() || null : value];
    }),
  );
}

/** Lädt die ganze Ausrüstung eines Profils, älteste zuerst. */
export async function getEquipment(profileId: string): Promise<Result<{ equipment: Equipment[] }>> {
  if (!profileId) return { ok: true, equipment: [] };
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("equipment")
    .select(COLUMNS)
    .eq("profile_id", profileId)
    .order("created_at", { ascending: true });
  if (error) return fail(error.message);
  return { ok: true, equipment: ((data as unknown as EquipmentRow[]) ?? []).map(toEquipment) };
}

/** Räder eines beliebigen Athleten ohne private Felder — für Ansichten wie den
 *  Bike-Fit-Tab, die auch der Trainer öffnet. */
export async function getBikesPublic(profileId: string): Promise<Result<{ bikes: PublicBike[] }>> {
  if (!profileId) return { ok: true, bikes: [] };
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("equipment_public")
    .select("id, profile_id, name, bike_type, crank_length_mm, created_at, updated_at")
    .eq("profile_id", profileId)
    .order("created_at", { ascending: true });
  if (error) return fail(error.message);
  const bikes = ((data as PublicBikeRow[]) ?? []).map((row) => ({
    id: row.id,
    profileId: row.profile_id,
    name: row.name,
    bikeType: row.bike_type ?? "road",
    crankLengthMm: row.crank_length_mm,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
  return { ok: true, bikes };
}

export async function createEquipment(
  profileId: string,
  input: EquipmentInput,
): Promise<Result<{ equipment: Equipment }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment")
    .insert({ profile_id: profileId, ...toRow(input) })
    .select(COLUMNS)
    .single<EquipmentRow>();
  if (error || !data) return fail(error?.message || "Fehler beim Anlegen");
  return { ok: true, equipment: toEquipment(data) };
}

export async function updateEquipment(
  equipmentId: string,
  input: Partial<EquipmentInput>,
): Promise<Result<{ equipment: Equipment }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment")
    .update(toRow(input))
    .eq("id", equipmentId)
    .select(COLUMNS)
    .single<EquipmentRow>();
  if (error || !data) return fail(error?.message || "Fehler beim Aktualisieren");
  return { ok: true, equipment: toEquipment(data) };
}

export async function deleteEquipment(equipmentId: string): Promise<Result<{ deletedId: string }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { error } = await client.from("equipment").delete().eq("id", equipmentId);
  if (error) return fail(error.message);
  return { ok: true, deletedId: equipmentId };
}

/** Legt mehrere Teile an — alle oder keines (ein Insert). */
export async function createParts(profileId: string, inputs: PartInput[]): Promise<Result<{ parts: Equipment[] }>> {
  if (inputs.length === 0) return { ok: true, parts: [] };
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  // Jede Zeile mit allen Spalten: fehlt eine nur in manchen, schreibt
  // supabase-js dort null statt des Standardwerts.
  const rows = inputs.map((input) => ({
    profile_id: profileId,
    kind: "part",
    parent_id: input.parentId,
    part_type: input.partType,
    name: input.name.trim(),
    brand: input.brand?.trim() || null,
    model: input.model?.trim() || null,
    variant: input.variant?.trim() || null,
    catalog_id: input.catalogId ?? null,
    installed_at: input.installedAt,
    start_km: input.startKm,
    tire_kind: input.tireKind ?? null,
    tire_width_mm: input.tireWidthMm ?? null,
  }));
  const { data, error } = await client.from("equipment").insert(rows).select(COLUMNS);
  if (error) return fail(error.message);
  return { ok: true, parts: ((data as unknown as EquipmentRow[]) ?? []).map(toEquipment) };
}

export type PartPlacement = Pick<PartInput, "installedAt" | "startKm">;

/** Setzt Einbaudatum und Start-km mehrerer Teile auf einmal. */
export async function moveParts(partIds: string[], to: PartPlacement): Promise<Result> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");
  const { error } = await client
    .from("equipment")
    .update({ installed_at: to.installedAt, start_km: to.startKm })
    .in("id", partIds);
  return error ? fail(error.message) : { ok: true };
}

/** Teile aller Athleten, die noch nicht in der gemeinsamen Liste stehen.
 *  Nur für Admins: alle anderen bekommen von der RLS nur ihre eigenen. */
export async function getPlaceholderParts(): Promise<Result<{ parts: Equipment[] }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment")
    .select(COLUMNS)
    .eq("kind", "part")
    .is("catalog_id", null)
    .order("created_at", { ascending: true });
  if (error) return fail(error.message);
  const parts = ((data as unknown as EquipmentRow[]) ?? []).map(toEquipment);
  // Eigene Teile-Arten („custom") passen in keine gemeinsame Liste.
  return { ok: true, parts: parts.filter((p) => p.brand && p.model && p.partType !== "custom") };
}

/** Verknüpft Platzhalter mit ihrem neuen Eintrag. Die Zeilen bleiben, damit
 *  auch km, Intervalle und Servicebuch. */
export async function linkToCatalog(equipmentIds: string[], catalogId: string): Promise<Result<{ linked: number }>> {
  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");

  const { data, error } = await client
    .from("equipment")
    .update({ catalog_id: catalogId })
    .in("id", equipmentIds)
    .select("id");
  if (error) return fail(error.message);
  const linked = (data as Array<{ id: string }> | null)?.length ?? 0;
  return linked > 0 ? { ok: true, linked } : fail("Kein Teil verknüpft");
}
