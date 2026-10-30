import { getImprintConfig } from "../api/supabase/config";
import { resolveImprint } from "../core/imprint.js";

/** Impressum-Angaben aus der Laufzeit-Konfig (Fahrplan 42, V3). Die Config
 *  ändert sich zur Laufzeit nicht (wird beim Seitenstart synchron geladen),
 *  deshalb kein State und kein Effect. */
export function useImprint(): ReturnType<typeof resolveImprint> {
  return resolveImprint(getImprintConfig());
}
