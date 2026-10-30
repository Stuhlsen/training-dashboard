/* ============================================================
   CORE/IMPRINT.JS — Impressum-Angaben aus der Laufzeit-Konfig (Fahrplan 42,
   Vertrag V3). Reine Logik: prüft, ob alle Pflichtangaben da sind. Die Werte
   selbst stehen nie im Repo, sondern kommen über IMPRINT_* in config.json.
   Bewusst keine Telefonnummer: der zweite Kontaktweg ist /kontakt.
   ============================================================ */

/** Reihenfolge = Anzeigereihenfolge im Impressum. */
export const IMPRINT_FIELDS = ["name", "street", "city", "email"];

/**
 * @param {unknown} raw  Wert von `window.__RUNTIME_CONFIG__.imprint` (kann fehlen).
 * @returns {{ values: Record<string, string>, missing: string[], complete: boolean }}
 */
export function resolveImprint(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? /** @type {Record<string, unknown>} */ (raw) : {};
  /** @type {Record<string, string>} */
  const values = {};
  /** @type {string[]} */
  const missing = [];
  for (const field of IMPRINT_FIELDS) {
    const entry = source[field];
    const value = typeof entry === "string" ? entry.trim() : "";
    values[field] = value;
    if (!value) missing.push(field);
  }
  return { values, missing, complete: missing.length === 0 };
}
