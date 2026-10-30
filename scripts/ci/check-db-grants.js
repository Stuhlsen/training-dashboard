#!/usr/bin/env node
/* ============================================================
   scripts/ci/check-db-grants.js — Fahrplan 42 E2

   Prüft, dass die Rolle service_role in einer frisch migrierten Datenbank
   jedes Recht hat, das ein Vertrag (scripts/lib/sync-db-contract.js) nennt.
   Ein fehlender Grant fällt so im PR auf statt als Produktionsausfall.

   Zwei Schritte, damit kein DB-Zugang im Skript steckt (CI und lokal rufen
   psql selbst im Compose-Container auf, s. .github/workflows/ci-db-grants.yml):

     node scripts/ci/check-db-grants.js --sql  | <psql -At> | node scripts/ci/check-db-grants.js --eval

   --sql   gibt eine SQL-Abfrage aus: je Prüfung eine Zeile "label|t" / "label|f"
   --eval  liest diese Zeilen von stdin, Exit 1 bei "f" oder fehlenden Zeilen

   Verträge: scripts/lib/sync-db-contract.js (sync) und
   admin-api/db-contract.js (admin-api). Weiterer Vertrag: in CONTRACTS eintragen.
   ============================================================ */

import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SYNC_DB_CONTRACT } from "../lib/sync-db-contract.js";

// admin-api ist CommonJS (admin-api/package.json), dieses Skript ESM.
const { ADMIN_API_DB_CONTRACT } = createRequire(import.meta.url)("../../admin-api/db-contract.js");

const ROLE = "service_role";
const IDENT = /^[a-z_][a-z0-9_]*$/;

/** Verträge, die geprüft werden: Name (Präfix im Label) → Vertrag. */
export const CONTRACTS = { sync: SYNC_DB_CONTRACT, "admin-api": ADMIN_API_DB_CONTRACT };

const ident = (s) => {
  if (!IDENT.test(s)) throw new Error(`check-db-grants: ungültiger Bezeichner "${s}"`);
  return s;
};

const columnCheck = (name, table, col, priv) => ({
  label: `${name}: ${table}.${col} ${priv}`,
  expr: `has_column_privilege('${ROLE}', 'public.${ident(table)}', '${ident(col)}', '${priv}')`,
});

/**
 * Alle Prüfungen eines oder mehrerer Verträge, ohne Duplikate.
 * @param {Record<string, Record<string, {table: string, select: string[], filter?: string[],
 *   write?: {insert?: string[], update?: string[], delete?: boolean}}>>} contracts
 * @returns {Array<{label: string, expr: string}>}
 */
export function buildChecks(contracts) {
  const seen = new Map();
  const add = (check) => seen.has(check.label) || seen.set(check.label, check);
  for (const [name, contract] of Object.entries(contracts)) {
    for (const { table, select, filter = [], write } of Object.values(contract)) {
      for (const col of [...select, ...filter]) add(columnCheck(name, table, col, "SELECT"));
      for (const col of write?.insert ?? []) add(columnCheck(name, table, col, "INSERT"));
      for (const col of write?.update ?? []) add(columnCheck(name, table, col, "UPDATE"));
      if (write?.delete) {
        add({
          label: `${name}: ${table} DELETE`,
          expr: `has_table_privilege('${ROLE}', 'public.${ident(table)}', 'DELETE')`,
        });
      }
    }
  }
  return [...seen.values()];
}

/** @param {Array<{label: string, expr: string}>} checks */
export function buildSql(checks) {
  return (
    checks
      .map((c) => `select '${c.label}' || '|' || case when ${c.expr} then 't' else 'f' end`)
      .join("\nunion all\n") + ";"
  );
}

/**
 * @param {Array<{label: string}>} checks
 * @param {string} output psql-Ausgabe (-At), eine Zeile "label|t|f" je Prüfung
 * @returns {{ok: boolean, failed: string[]}} failed = Prüfungen mit f oder ohne Zeile
 */
export function evaluate(checks, output) {
  const results = new Map(
    output
      .split(/\r?\n/)
      .filter(Boolean)
      .map((line) => {
        const i = line.lastIndexOf("|");
        return [line.slice(0, i), line.slice(i + 1).trim()];
      })
  );
  const failed = checks.filter((c) => results.get(c.label) !== "t").map((c) => c.label);
  return { ok: failed.length === 0, failed };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString("utf-8");
}

async function main(mode) {
  const checks = buildChecks(CONTRACTS);
  if (mode === "--sql") {
    process.stdout.write(buildSql(checks) + "\n");
    return 0;
  }
  if (mode === "--eval") {
    const { ok, failed } = evaluate(checks, await readStdin());
    if (!ok) {
      process.stderr.write(`FEHLT oder verweigert (${failed.length} von ${checks.length}):\n`);
      for (const label of failed) process.stderr.write(`  - ${label} (${ROLE})\n`);
      return 1;
    }
    process.stdout.write(`OK: ${checks.length} ${ROLE}-Rechte vorhanden\n`);
    return 0;
  }
  process.stderr.write("Aufruf: check-db-grants.js --sql | --eval\n");
  return 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  process.exitCode = await main(process.argv[2]);
}
