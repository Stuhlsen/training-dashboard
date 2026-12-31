/* Tests: .github/workflows — Regeln, die man erst auf GitHub merken würde. */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8");

/** Der Text eines Blocks bis zum nächsten mit gleicher Einrückung. */
const block = (yaml, key, indent) =>
  yaml.match(new RegExp(`^ {${indent}}${key}:.*\\n(?:(?: {${indent + 1},}.*|\\s*)\\n)*`, "m"))?.[0] ?? "";

// "app" ist auf main eine Pflicht-Prüfung. Startet der Workflow nicht, wartet
// GitHub ewig darauf.
test("die App-Prüfung startet bei jedem PR", () => {
  const trigger = block(read(".github/workflows/ci-app.yml"), "pull_request", 2);
  assert.notEqual(trigger, "");
  assert.doesNotMatch(trigger, /paths/);
});

// Issue #226: ein Image, das nicht startet, darf nicht veröffentlicht werden.
test("kein Image wird ohne Start-Test veröffentlicht", () => {
  const yaml = read(".github/workflows/publish-images.yml");
  assert.match(block(yaml, "smoke", 2), /\.github\/scripts\/smoke-images\.sh/);
  for (const job of ["frontend", "sync", "migrate", "admin-api"]) {
    assert.match(block(yaml, job, 2), /needs: smoke/, job);
  }
});

test("Änderungen am Start-Test lösen ihn im PR auch aus", () => {
  const trigger = block(read(".github/workflows/publish-images.yml"), "pull_request", 2);
  assert.match(trigger, /\.github\/scripts\/\*\*/);
});
