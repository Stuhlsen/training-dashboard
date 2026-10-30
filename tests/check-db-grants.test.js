import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildChecks, buildSql, evaluate, CONTRACTS } from "../scripts/ci/check-db-grants.js";

const CONTRACT = {
  a: {
    table: "t_a",
    select: ["c1", "c2"],
    filter: ["f1"],
    write: { insert: ["c1"], update: ["c2"], delete: true },
  },
  b: { table: "t_b", select: ["x"] },
  // zweiter Eintrag derselben Tabelle: Prüfung darf nicht doppelt laufen
  b_part: { table: "t_b", select: ["x"] },
};

describe("buildChecks", () => {
  const checks = buildChecks({ test: CONTRACT });
  const labels = checks.map((c) => c.label);

  it("checks select and filter columns as SELECT", () => {
    assert.ok(labels.includes("test: t_a.c1 SELECT"));
    assert.ok(labels.includes("test: t_a.f1 SELECT"));
  });

  it("checks insert and update columns and the delete table right", () => {
    assert.ok(labels.includes("test: t_a.c1 INSERT"));
    assert.ok(labels.includes("test: t_a.c2 UPDATE"));
    assert.ok(labels.includes("test: t_a DELETE"));
  });

  it("does not check DELETE when the contract does not use it", () => {
    assert.ok(!labels.includes("test: t_b DELETE"));
  });

  it("lists each check only once", () => {
    assert.equal(labels.length, new Set(labels).size);
  });

  it("uses has_column_privilege for columns and has_table_privilege for DELETE", () => {
    const col = checks.find((c) => c.label === "test: t_a.c1 SELECT");
    const del = checks.find((c) => c.label === "test: t_a DELETE");
    assert.equal(col.expr, "has_column_privilege('service_role', 'public.t_a', 'c1', 'SELECT')");
    assert.equal(del.expr, "has_table_privilege('service_role', 'public.t_a', 'DELETE')");
  });
});

describe("buildSql", () => {
  it("emits one row per check as label|boolean", () => {
    const sql = buildSql(buildChecks({ test: { b: CONTRACT.b } }));
    assert.match(sql, /select 'test: t_b\.x SELECT' \|\| '\|' \|\| /);
  });
});

describe("evaluate", () => {
  const checks = buildChecks({ test: { b: CONTRACT.b } });

  it("is ok when every row is t", () => {
    assert.deepEqual(evaluate(checks, "test: t_b.x SELECT|t\n"), { ok: true, failed: [] });
  });

  it("lists the checks whose value is f", () => {
    const r = evaluate(checks, "test: t_b.x SELECT|f\n");
    assert.equal(r.ok, false);
    assert.deepEqual(r.failed, ["test: t_b.x SELECT"]);
  });

  it("fails when psql returned fewer rows than expected (e.g. SQL error)", () => {
    const r = evaluate(checks, "");
    assert.equal(r.ok, false);
    assert.deepEqual(r.failed, ["test: t_b.x SELECT"]);
  });
});

describe("CONTRACTS", () => {
  it("reads both the sync and the admin-api contract", () => {
    assert.deepEqual(Object.keys(CONTRACTS), ["sync", "admin-api"]);
    const labels = buildChecks(CONTRACTS).map((c) => c.label);
    assert.ok(labels.some((l) => l.startsWith("sync: ")));
    assert.ok(labels.some((l) => l.startsWith("admin-api: ")));
    assert.ok(!labels.includes("admin-api: admin_audit_log DELETE"));
    assert.ok(labels.includes("admin-api: recipe_comments DELETE"));
  });
});
