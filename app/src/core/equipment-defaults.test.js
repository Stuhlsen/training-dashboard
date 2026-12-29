/* Tests: core/equipment-defaults.js — Teile-Vokabular, Tätigkeiten und
   Richtwerte (Fahrplan 35 E2, Verträge V2 + V2b). */

import { test } from "vitest";
import assert from "node:assert/strict";
import {
  DEFAULT_SHOE_LIMITS,
  PART_TYPES,
  TASKS,
  TASKS_BY_PART_TYPE,
  defaultIntervalsFor,
  defaultIntervalsForShoe,
  defaultPartsForSetup,
  routingGroupOf,
} from "./equipment-defaults.js";

const OIL_TUBELESS = {
  kind: "bike",
  chainCare: "oil",
  tireSetup: "tubeless",
  shifting: "mechanical",
};
const WAX_TUBE = { kind: "bike", chainCare: "wax", tireSetup: "tube", shifting: "electronic" };
const value = (partType, setup, task) =>
  defaultIntervalsFor(partType, setup).find((i) => i.task === task)?.value;

test("Vokabular: 27 Gruppen am Rad plus Ritzel (Rolle) und eigenes Teil", () => {
  assert.equal(PART_TYPES.length, 29);
  assert.equal(new Set(PART_TYPES).size, 29);
});

test("Routing-Gruppen wie im Vertrag V2; Unbekanntes zählt als Rest", () => {
  assert.equal(routingGroupOf("chain"), "drivetrain");
  assert.equal(routingGroupOf("cables"), "drivetrain");
  assert.equal(routingGroupOf("cassette"), "cassette");
  assert.equal(routingGroupOf("cog"), "cassette");
  assert.equal(routingGroupOf("wheel_bearings_rear"), "rear_wheel");
  assert.equal(routingGroupOf("wheel_bearings_front"), "rest");
  assert.equal(routingGroupOf("gibt-es-nicht"), "rest");
});

test("Kette: Wachs und Öl haben verschiedene Schmier-Intervalle", () => {
  assert.equal(value("chain", OIL_TUBELESS, "lubricate"), 200);
  assert.equal(value("chain", WAX_TUBE, "lubricate"), 240);
});

test("Kettenpflege nicht beantwortet: das kürzere Intervall (Öl)", () => {
  assert.equal(value("chain", {}, "lubricate"), 200);
  assert.equal(value("chain", undefined, "lubricate"), 200);
});

test("Dichtmilch nur bei Tubeless, Schaltzüge nur bei mechanischer Schaltung", () => {
  assert.deepEqual(
    defaultIntervalsFor("sealant", OIL_TUBELESS).map((i) => i.task),
    ["check_sealant", "refresh_sealant"]
  );
  assert.deepEqual(defaultIntervalsFor("sealant", WAX_TUBE), []);
  assert.equal(defaultIntervalsFor("cables", OIL_TUBELESS).length, 1);
  assert.deepEqual(defaultIntervalsFor("cables", WAX_TUBE), []);
});

test("jedes Intervall ist gültig und seine Tätigkeit am Teil auswählbar", () => {
  for (const partType of PART_TYPES) {
    for (const interval of defaultIntervalsFor(partType, OIL_TUBELESS)) {
      assert.ok(
        TASKS_BY_PART_TYPE[partType].includes(interval.task),
        `${partType}: ${interval.task}`
      );
      assert.ok(["km", "days"].includes(interval.basis));
      assert.ok(interval.value > 0);
      assert.equal(interval.source, "default");
    }
  }
});

test("jedes Teil am Rad hat mindestens einen Richtwert, eigenes und unbekanntes Teil keinen", () => {
  for (const partType of PART_TYPES.filter((p) => p !== "custom")) {
    assert.ok(defaultIntervalsFor(partType, OIL_TUBELESS).length > 0, partType);
  }
  assert.deepEqual(defaultIntervalsFor("custom", OIL_TUBELESS), []);
  assert.deepEqual(defaultIntervalsFor("gibt-es-nicht", OIL_TUBELESS), []);
});

test("Auswahl je Teil: nur bekannte Tätigkeiten, immer mit Austausch und eigener", () => {
  assert.deepEqual(Object.keys(TASKS_BY_PART_TYPE).sort(), [...PART_TYPES].sort());
  for (const [partType, tasks] of Object.entries(TASKS_BY_PART_TYPE)) {
    assert.ok(
      tasks.every((t) => TASKS.includes(t)),
      partType
    );
    assert.equal(new Set(tasks).size, tasks.length, partType);
    assert.ok(tasks.includes("replace") && tasks.includes("custom"), partType);
  }
});

test("Ergebnis ist eine Kopie: Ändern verfälscht die Tabelle nicht", () => {
  defaultIntervalsFor("chain", OIL_TUBELESS)[0].value = 1;
  assert.equal(value("chain", OIL_TUBELESS, "lubricate"), 200);
});

test("Teile-Vorschlag: alle 27 am Rad, Verschleißteile vorausgewählt", () => {
  const parts = defaultPartsForSetup(OIL_TUBELESS);
  assert.equal(parts.length, 27);
  const selected = parts.filter((p) => p.preselected).map((p) => p.partType);
  assert.ok(
    selected.includes("chain") && selected.includes("sealant") && selected.includes("cables")
  );
  assert.ok(!selected.includes("headset") && !selected.includes("bolts_cockpit"));
});

test("Teile-Vorschlag folgt dem Setup: ohne Dichtmilch und ohne Züge", () => {
  const types = defaultPartsForSetup(WAX_TUBE).map((p) => p.partType);
  assert.equal(types.length, 25);
  assert.ok(!types.includes("sealant") && !types.includes("cables"));
});

test("Teile-Vorschlag für Rolle und Smart-Bike", () => {
  assert.deepEqual(defaultPartsForSetup({ kind: "trainer" }), [
    { partType: "cog", preselected: true },
  ]);
  assert.deepEqual(defaultPartsForSetup({ kind: "smart_bike" }), []);
});

test("Schuhe: je Kategorie eine Grenze als Austausch-Intervall in km", () => {
  assert.deepEqual(Object.keys(DEFAULT_SHOE_LIMITS).sort(), [
    "alltag",
    "tempo",
    "trail",
    "wettkampf",
  ]);
  assert.deepEqual(defaultIntervalsForShoe("alltag"), [
    { task: "replace", basis: "km", value: 650, source: "default" },
  ]);
  assert.deepEqual(defaultIntervalsForShoe(null), defaultIntervalsForShoe("alltag"));
});
