import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SYNC_DB_CONTRACT, selectParam } from "../scripts/lib/sync-db-contract.js";

const LIB_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "scripts", "lib");

function jsFilesIn(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return jsFilesIn(p);
    return e.name.endsWith(".js") ? [p] : [];
  });
}

describe("selectParam", () => {
  it("joins the select columns of an entry with commas", () => {
    assert.equal(selectParam("goals"), "kind,target_value,created_at");
    assert.equal(selectParam("goals"), SYNC_DB_CONTRACT.goals.select.join(","));
  });

  it("throws for an entry that is not in the contract", () => {
    assert.throws(() => selectParam("nope"), /nope/);
  });
});

describe("SYNC_DB_CONTRACT", () => {
  it("has a table name and a non-empty select list for every entry", () => {
    for (const [name, entry] of Object.entries(SYNC_DB_CONTRACT)) {
      assert.ok(entry.table, `${name}: table fehlt`);
      assert.ok(entry.select.length > 0, `${name}: select leer`);
    }
  });

  it("lists the write rights of the training tables and the wahoo tokens", () => {
    assert.equal(SYNC_DB_CONTRACT.training_rides.write.delete, true);
    assert.equal(SYNC_DB_CONTRACT.training_wellness.write.delete, true);
    assert.ok(SYNC_DB_CONTRACT.training_profile_data.write.insert.length > 0);
    assert.ok(SYNC_DB_CONTRACT.athlete_wahoo_tokens.write.update.includes("refresh_token"));
  });

  it("keeps the anon-only session_formats table out", () => {
    assert.ok(!Object.values(SYNC_DB_CONTRACT).some((e) => e.table === "session_formats"));
  });
});

describe("Drift: select= literals outside the contract", () => {
  it("finds no select= literal in scripts/lib except contract and anon formats-fetch", () => {
    const offenders = jsFilesIn(LIB_DIR)
      .filter((f) => !["sync-db-contract.js", "formats-fetch.js"].includes(path.basename(f)))
      .filter((f) => /select=(?!\$\{selectParam\()[A-Za-z_*$]/.test(fs.readFileSync(f, "utf-8")))
      .map((f) => path.relative(LIB_DIR, f));
    assert.deepEqual(offenders, []);
  });
});
