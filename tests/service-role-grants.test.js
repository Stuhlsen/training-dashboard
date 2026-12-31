/* Tests: supabase/migrations — der Sync liest und schreibt als service_role.
   Selbst-gehostet bekommt die Rolle keine Rechte von allein, jede Tabelle
   braucht ein eigenes grant select (Issue #264). */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = path.join(ROOT, "supabase", "migrations");
const SYNC_LIB = path.join(ROOT, "scripts", "lib");
/** Liest der Sync anonym. */
const ANON_ONLY = new Set(["session_formats"]);

const upSql = fs
  .readdirSync(MIGRATIONS)
  .filter((file) => file.endsWith(".sql"))
  .map((file) => fs.readFileSync(path.join(MIGRATIONS, file), "utf8").split("-- migrate:down")[0])
  .join("\n")
  .replace(/--.*$/gm, "");

const hasSelect = (table) =>
  upSql
    .split(";")
    .some((statement) =>
      new RegExp(
        `grant\\s[^;]*\\b(select|all)\\b[^;]*\\son\\s+(table\\s+)?public\\.${table}\\b[^;]*\\bservice_role\\b`,
        "i"
      ).test(statement)
    );

const syncTables = [
  ...new Set(
    fs
      .readdirSync(SYNC_LIB)
      .filter((file) => file.endsWith(".js"))
      .flatMap((file) => [
        ...fs.readFileSync(path.join(SYNC_LIB, file), "utf8").matchAll(/rest\/v1\/([a-z_]+)/g),
      ])
      .map((match) => match[1])
  ),
].filter((table) => !ANON_ONLY.has(table));

test("der Sync nennt die Tabellen, die er liest", () => {
  assert.ok(syncTables.includes("goals"));
});

test("service_role darf jede Tabelle lesen, die der Sync anfragt", () => {
  assert.deepEqual(
    syncTables.filter((table) => !hasSelect(table)),
    []
  );
});

// Ein Abbruch durch podman stop ist kein Fehler (Issue #263).
test("der Sync-Loop endet bei SIGTERM mit 0", () => {
  const script = fs.readFileSync(path.join(ROOT, "scripts", "docker-entrypoint.sh"), "utf8");
  const terminate = script.match(/terminate\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(terminate, /exit 0/);
});
