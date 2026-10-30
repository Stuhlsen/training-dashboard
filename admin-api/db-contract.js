/* ============================================================
   admin-api/db-contract.js — Fahrplan 42 E3

   Einzige Quelle dafür, welche Tabellen/Spalten admin-api mit dem
   SUPABASE_SERVICE_ROLE_KEY über PostgREST liest und schreibt (Gegenstück zu
   scripts/lib/sync-db-contract.js). Zwei Verbraucher:
   - die Module bauen `select=` über selectParam() daraus,
   - scripts/ci/check-db-grants.js prüft in CI gegen eine frisch migrierte
     Datenbank, dass service_role jedes Recht wirklich hat.
   Neue Spalte/Tabelle in admin-api → HIER eintragen, sonst fällt sie erst in
   Produktion auf (fehlender Grant). admin-api/db-contract.test.js schlägt an,
   wenn ein `select=`-Literal an der Vertragsdatei vorbei gebaut wird.

   Aufbau je Eintrag wie im Sync-Vertrag:
   - table:  echter Tabellenname (mehrere Einträge pro Tabelle sind erlaubt,
             je Abfrage ein Eintrag)
   - select: Spalten im `select=`-Parameter (SELECT-Recht nötig)
   - filter: Spalten, die nur in Filtern/Sortierung vorkommen (SELECT nötig)
   - write:  nur wenn admin-api schreibt — insert/update = Spaltenlisten,
             delete = true/false (Tabellenrecht)

   Nicht hier:
   - auth.js: liest profiles_visible mit dem Aufrufer-JWT (Rolle
     authenticated), nicht mit service_role.
   - GoTrue-Aufrufe (/admin/...): kein PostgREST, keine Tabellenrechte.
   Hinweis: `Prefer: return=representation` (recipes, ingredient_requests,
   recipe_comments) verlangt SELECT auf ALLE Spalten der Tabelle; diese Tabellen
   sind per Tabellen-Grant abgedeckt, der Check sieht das nicht spaltenweise.
   ============================================================ */

/** @type {Record<string, { table: string, select: string[], filter?: string[],
 *   write?: { insert?: string[], update?: string[], delete?: boolean } }>} */
const ADMIN_API_DB_CONTRACT = {
  // users.js listUsers
  profiles_list: {
    table: "profiles",
    select: ["id", "display_name", "has_password", "role", "is_admin", "is_verified_author", "updated_at"],
  },
  plan_cards_updated: {
    table: "plan_cards",
    select: ["athlete_id", "updated_at"],
  },
  athlete_sync_config_updated: {
    table: "athlete_sync_config",
    select: ["profile_id", "updated_at"],
  },
  // users.js setVerifiedAuthor / deleteUser / resendUserLink, recipes.js isVerifiedAuthor
  profiles_id: { table: "profiles", select: ["id"] },
  profiles_audit: { table: "profiles", select: ["display_name", "role", "is_admin"], filter: ["id"] },
  profiles_has_password: { table: "profiles", select: ["has_password"], filter: ["id"] },
  profiles_verified_author: { table: "profiles", select: ["is_verified_author"], filter: ["id"] },
  // invite.js (role, is_admin) und users.js setVerifiedAuthor (is_verified_author)
  profiles_write: {
    table: "profiles",
    select: [],
    filter: ["id"],
    write: { update: ["role", "is_admin", "is_verified_author"] },
  },
  // users.js writeAuditLog (return=minimal → kein SELECT nötig)
  admin_audit_log: {
    table: "admin_audit_log",
    select: [],
    write: { insert: ["actor_id", "target_user_id", "target_email", "action", "details"] },
  },
  // recipes.js (Einreichen/Ändern/Zurückziehen) und recipe-review.js (Freigabe)
  recipes: {
    table: "recipes",
    select: ["id", "status", "submitted_by"],
    write: {
      insert: [
        "source",
        "status",
        "submitted_by",
        "external_id",
        "title",
        "meal_type",
        "diet_tags",
        "contains_tags",
        "servings",
        "prep_minutes",
        "ingredients",
        "instructions",
        "nutrition",
        "image_url",
      ],
      update: [
        "title",
        "meal_type",
        "diet_tags",
        "contains_tags",
        "servings",
        "prep_minutes",
        "ingredients",
        "instructions",
        "nutrition",
        "image_url",
        "status",
        "rejection_reason",
      ],
      delete: true,
    },
  },
  recipes_open: { table: "recipes", select: ["id"], filter: ["submitted_by", "status"] },
  // recipes.js updateRecipe: alte Stimmen nach Inhaltsänderung entfernen
  recipe_votes: { table: "recipe_votes", select: [], filter: ["recipe_id"], write: { delete: true } },
  meal_plan_entries: { table: "meal_plan_entries", select: ["id"], filter: ["recipe_id"] },
  ingredient_requests: {
    table: "ingredient_requests",
    select: ["id"],
    filter: ["requested_by"],
    write: { insert: ["requested_by", "name", "note"] },
  },
  // recipe-comments.js
  recipe_comments: {
    table: "recipe_comments",
    select: ["id", "recipe_id", "athlete_id"],
    write: { delete: true },
  },
  // wahoo.js: Status lesen, Token zum Widerruf lesen, Upsert nach OAuth, Zeile löschen
  wahoo_status: { table: "athlete_wahoo_tokens", select: ["scope", "expires_at"], filter: ["profile_id"] },
  wahoo_access_token: { table: "athlete_wahoo_tokens", select: ["access_token"], filter: ["profile_id"] },
  athlete_wahoo_tokens: {
    table: "athlete_wahoo_tokens",
    select: [],
    filter: ["profile_id"],
    write: {
      insert: ["profile_id", "access_token", "refresh_token", "expires_at", "scope"],
      update: ["access_token", "refresh_token", "expires_at", "scope"],
      delete: true,
    },
  },
};

/**
 * `select=`-Wert für einen Vertragseintrag.
 * @param {string} name Schlüssel in ADMIN_API_DB_CONTRACT
 * @returns {string} z. B. "id,recipe_id,athlete_id"
 */
function selectParam(name) {
  const entry = ADMIN_API_DB_CONTRACT[name];
  if (!entry) throw new Error(`admin-api db-contract: kein Eintrag "${name}"`);
  return entry.select.join(",");
}

module.exports = { ADMIN_API_DB_CONTRACT, selectParam };
