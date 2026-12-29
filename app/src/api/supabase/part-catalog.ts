/* Gemeinsame Teile-Liste (Migration 0086, Fahrplan 35 V1b): Marke, Modell und
   Ausführung je Teile-Art. Alle Eingeloggten lesen, nur Admins schreiben (RLS).
   Steht ein Teil nicht darin, legt der Athlet es als Platzhalter an: eine
   equipment-Zeile mit eigener Marke/Modell und catalogId = null. */

import { supabase, getAuthedClient } from "./client";
import type { Result, ResultError } from "../types";

export interface CatalogPart {
  id: string;
  partType: string;
  brand: string;
  model: string;
  /** Größe/Ausführung, z. B. "40-622"; leer = keine. */
  variant: string;
  /** Maße fürs 3D-Rad, z. B. { width_mm: 40 }. */
  specs: Record<string, unknown>;
  /** Eigene 3D-Form; null = Standardform der Teile-Art. */
  modelKey: string | null;
}

interface CatalogRow {
  id: string;
  part_type: string;
  brand: string;
  model: string;
  variant: string;
  specs: Record<string, unknown>;
  model_key: string | null;
}

const COLUMNS = "id, part_type, brand, model, variant, specs, model_key";

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

const toPart = (row: CatalogRow): CatalogPart => ({
  id: row.id,
  partType: row.part_type,
  brand: row.brand,
  model: row.model,
  variant: row.variant,
  specs: row.specs,
  modelKey: row.model_key,
});

/** Alle Einträge einer Teile-Art, nach Marke sortiert. */
export async function getCatalogParts(partType: string): Promise<Result<{ parts: CatalogPart[] }>> {
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("part_catalog")
    .select(COLUMNS)
    .eq("part_type", partType)
    .order("brand", { ascending: true });
  if (error) return fail(error.message);
  return { ok: true, parts: ((data as CatalogRow[]) ?? []).map(toPart) };
}

export interface CatalogPartInput {
  partType: string;
  brand: string;
  model: string;
  variant: string | null;
}

const sameText = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Eintrag anlegen oder den vorhandenen nehmen (groß/klein egal). So lässt
 *  sich „In die Liste aufnehmen" gefahrlos wiederholen. Nur Admins (RLS). */
export async function ensureCatalogPart(input: CatalogPartInput): Promise<Result<{ part: CatalogPart }>> {
  const wanted = { brand: input.brand.trim(), model: input.model.trim(), variant: input.variant?.trim() ?? "" };
  const existing = await getCatalogParts(input.partType);
  if (!existing.ok) return existing;
  const match = existing.parts.find(
    (p) =>
      sameText(p.brand, wanted.brand) && sameText(p.model, wanted.model) && sameText(p.variant, wanted.variant),
  );
  if (match) return { ok: true, part: match };

  const client = await getAuthedClient();
  if (!client) return fail("Nicht eingeloggt");
  const { data, error } = await client
    .from("part_catalog")
    .insert({ part_type: input.partType, ...wanted })
    .select(COLUMNS)
    .single<CatalogRow>();
  if (error || !data) return fail(error?.message || "Fehler beim Anlegen");
  return { ok: true, part: toPart(data) };
}
