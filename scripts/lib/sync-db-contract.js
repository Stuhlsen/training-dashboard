/* ============================================================
   scripts/lib/sync-db-contract.js — Fahrplan 42 E2

   Einzige Quelle dafür, welche Tabellen/Spalten der Sync mit dem
   service_role-Key liest und schreibt. Zwei Verbraucher:
   - die Fetch-Module bauen `select=` über selectParam() daraus,
   - scripts/ci/check-db-grants.js prüft in CI gegen eine frisch migrierte
     Datenbank, dass service_role jedes Recht wirklich hat.
   Neue Spalte/Tabelle im Sync → HIER eintragen, sonst fällt sie erst in
   Produktion auf (fehlender Grant). tests/sync-db-contract.test.js schlägt an,
   wenn ein `select=`-Literal an der Vertragsdatei vorbei gebaut wird.

   Aufbau je Eintrag:
   - table:  echter Tabellenname (mehrere Einträge pro Tabelle sind erlaubt,
             falls eine Abfrage nur ein Teil-Set liest)
   - select: Spalten im `select=`-Parameter (SELECT-Recht nötig)
   - filter: Spalten, die nur in Filtern/Sortierung vorkommen (SELECT nötig)
   - write:  nur wenn der Sync schreibt — insert/update = Spaltenlisten,
             delete = true/false (Tabellenrecht)
   Nicht hier: formats-fetch.js (session_formats) läuft mit dem anon-Key.
   ============================================================ */

/** @type {Record<string, { table: string, select: string[], filter?: string[],
 *   write?: { insert?: string[], update?: string[], delete?: boolean } }>} */
export const SYNC_DB_CONTRACT = {
  athlete_sync_config: {
    table: "athlete_sync_config",
    select: [
      "profile_id",
      "athlete_key",
      "intervals_api_key",
      "intervals_athlete_id",
      "weather_lat",
      "weather_lon",
    ],
  },
  profiles: {
    table: "profiles",
    select: [
      "id",
      "display_name",
      "ftp_public",
      "plan_offset_weeks",
      "birthdate",
      "resting_hr",
      "hr_max",
      "sports",
    ],
  },
  plan_cards: {
    table: "plan_cards",
    select: [
      "id",
      "planned_date",
      "moved_from_date",
      "sort_order",
      "title",
      "workout_type",
      "workout_structure",
      "status",
      "sport",
    ],
    filter: ["athlete_id"],
  },
  training_plans: {
    table: "training_plans",
    select: ["id", "is_active", "start_date", "end_date", "week_model"],
    filter: ["athlete_id", "created_at"],
  },
  goals: {
    table: "goals",
    select: ["kind", "target_value", "created_at"],
    filter: ["athlete_id", "is_active"],
  },
  ftp_history: {
    table: "ftp_history",
    select: ["ftp_watt", "valid_from", "source"],
    filter: ["profile_id"],
  },
  // training-store.js: Upsert (INSERT + UPDATE über on_conflict), danach nur
  // veraltete Schlüssel im geladenen Zeitraum löschen.
  training_rides: {
    table: "training_rides",
    select: ["ride_key"],
    filter: ["profile_id", "ride_date"],
    write: {
      insert: ["profile_id", "ride_key", "ride_date", "start_time", "sport", "data"],
      update: ["ride_date", "start_time", "sport", "data"],
      delete: true,
    },
  },
  training_wellness: {
    table: "training_wellness",
    select: ["day"],
    filter: ["profile_id"],
    write: {
      insert: ["profile_id", "day", "data"],
      update: ["data"],
      delete: true,
    },
  },
  training_profile_data: {
    table: "training_profile_data",
    select: ["profile_id"],
    write: {
      insert: [
        "profile_id",
        "power_curves",
        "forecast",
        "athlete_weight",
        "wellness_meta",
        "meta",
        "extra",
      ],
      update: ["power_curves", "forecast", "athlete_weight", "wellness_meta", "meta", "extra"],
      delete: false,
    },
  },
  // wahoo-fetch.js: Token lesen, nach Refresh zurückschreiben (Upsert).
  athlete_wahoo_tokens: {
    table: "athlete_wahoo_tokens",
    select: ["access_token", "refresh_token", "expires_at", "scope"],
    filter: ["profile_id"],
    write: {
      insert: ["profile_id", "access_token", "refresh_token", "expires_at", "scope"],
      update: ["access_token", "refresh_token", "expires_at", "scope"],
      delete: false,
    },
  },
};

/**
 * `select=`-Wert für einen Vertragseintrag.
 * @param {string} name Schlüssel in SYNC_DB_CONTRACT
 * @returns {string} z. B. "kind,target_value,created_at"
 */
export function selectParam(name) {
  const entry = SYNC_DB_CONTRACT[name];
  if (!entry) throw new Error(`sync-db-contract: kein Eintrag "${name}"`);
  return entry.select.join(",");
}
