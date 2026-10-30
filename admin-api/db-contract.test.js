const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { ADMIN_API_DB_CONTRACT, selectParam } = require("./db-contract");

describe("selectParam", () => {
  it("joins the select columns of an entry with commas", () => {
    assert.equal(selectParam("recipe_comments"), "id,recipe_id,athlete_id");
    assert.equal(selectParam("recipe_comments"), ADMIN_API_DB_CONTRACT.recipe_comments.select.join(","));
  });

  it("throws for an entry that is not in the contract", () => {
    assert.throws(() => selectParam("nope"), /nope/);
  });
});

describe("ADMIN_API_DB_CONTRACT", () => {
  it("has a table name for every entry and at least one right to check", () => {
    for (const [name, entry] of Object.entries(ADMIN_API_DB_CONTRACT)) {
      assert.ok(entry.table, `${name}: table fehlt`);
      const rights = [...entry.select, ...(entry.filter ?? [])].length + (entry.write ? 1 : 0);
      assert.ok(rights > 0, `${name}: kein Recht hinterlegt`);
    }
  });

  it("lists the audit log insert and the delete rights", () => {
    assert.ok(ADMIN_API_DB_CONTRACT.admin_audit_log.write.insert.includes("action"));
    assert.equal(ADMIN_API_DB_CONTRACT.recipes.write.delete, true);
    assert.equal(ADMIN_API_DB_CONTRACT.recipe_votes.write.delete, true);
    assert.equal(ADMIN_API_DB_CONTRACT.recipe_comments.write.delete, true);
    assert.equal(ADMIN_API_DB_CONTRACT.athlete_wahoo_tokens.write.delete, true);
  });

  it("keeps the caller-JWT read of auth.js (profiles_visible) out", () => {
    assert.ok(!Object.values(ADMIN_API_DB_CONTRACT).some((e) => e.table === "profiles_visible"));
  });
});

describe("Drift: select= literals outside the contract", () => {
  it("finds no select= literal in admin-api/*.js except the contract and auth.js", () => {
    // auth.js liest mit dem Aufrufer-JWT (Rolle authenticated), nicht mit service_role.
    const offenders = fs
      .readdirSync(__dirname)
      .filter((f) => f.endsWith(".js") && !f.endsWith(".test.js"))
      .filter((f) => !["db-contract.js", "auth.js"].includes(f))
      .filter((f) => /select=(?!\$\{selectParam\()[A-Za-z_*$]/.test(fs.readFileSync(path.join(__dirname, f), "utf-8")))
      .sort();
    assert.deepEqual(offenders, []);
  });
});
