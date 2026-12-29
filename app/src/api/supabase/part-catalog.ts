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

const fail = (message: string): { ok: false; error: ResultError } => ({ ok: false, error: { code: "UNKNOWN", message } });

/** Alle Einträge einer Teile-Art, nach Marke sortiert. */
export async function getCatalogParts(partType: string): Promise<Result<{ parts: CatalogPart[] }>> {
  const client = (await getAuthedClient()) ?? supabase;
  if (!client) return fail("Supabase nicht konfiguriert");

  const { data, error } = await client
    .from("part_catalog")
    .select("id, part_type, brand, model, variant, specs, model_key")
    .eq("part_type", partType)
    .order("brand", { ascending: true });
  if (error) return fail(error.message);
  const parts = ((data as CatalogRow[]) ?? []).map((row) => ({
    id: row.id,
    partType: row.part_type,
    brand: row.brand,
    model: row.model,
    variant: row.variant,
    specs: row.specs,
    modelKey: row.model_key,
  }));
  return { ok: true, parts };
}
