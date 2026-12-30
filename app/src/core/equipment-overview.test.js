/* Tests: core/equipment-overview.js — Übersicht für den Ausrüstungs-Tab (Fahrplan 35 E4). */

import assert from "node:assert/strict";
import { test } from "vitest";
import {
  evaluateEquipment,
  odometerReader,
  postponePatch,
  recordedKmOn,
  startKmFromOdometer,
} from "./equipment-overview.js";

const TODAY = "2026-12-29";
const bike = { id: "b", kind: "bike", isDefault: true };
const chain = { id: "c", kind: "part", partType: "chain", parentId: "b", installedAt: "2026-01-01" };
const saddle = { id: "s", kind: "part", partType: "saddle", parentId: "b", installedAt: "2026-01-01" };
const lube = { id: "i1", equipmentId: "c", task: "lubricate", basis: "km", value: 200 };
const ride = (date, km, over = {}) => ({ activityId: `${date}-${km}`, date, km, sport: "ride", ...over });

const evaluate = (over = {}) =>
  evaluateEquipment({
    equipment: [bike, saddle, chain],
    intervals: [lube],
    entries: [],
    rides: [ride("2026-02-01", 170)],
    todayISO: TODAY,
    ...over,
  });

test("evaluateEquipment: Gerät mit Teilen, km und Status; Dringendes zuerst", () => {
  const { devices, dueCount, soonCount } = evaluate();
  assert.equal(devices.length, 1);
  assert.equal(devices[0].totalKm, 170);
  assert.equal(devices[0].status, "soon");
  assert.deepEqual(
    devices[0].parts.map((p) => [p.item.id, p.status, p.totalKm]),
    [
      ["c", "soon", 170],
      ["s", "ok", 170],
    ]
  );
  assert.deepEqual([dueCount, soonCount], [0, 1]);
});

test("evaluateEquipment: gleiche Dringlichkeit → Reihenfolge der Teile-Liste", () => {
  const { devices } = evaluate({ intervals: [] });
  assert.deepEqual(devices[0].parts.map((p) => p.item.id), ["c", "s"]);
});

test("evaluateEquipment: km seit dem letzten Service, stornierte zählen nicht", () => {
  const entry = (id, servicedOn, voidedAt = null) => ({
    id,
    bikeId: "b",
    servicedOn,
    createdAt: `${servicedOn}T12:00:00Z`,
    voidedAt,
    items: [{ equipmentId: "c", task: "lubricate", resetsIntervalId: "i1" }],
  });
  const rides = [ride("2026-02-01", 170), ride("2026-03-05", 40)];
  const entries = [entry("a", "2026-03-01"), entry("x", "2026-03-10", "2026-03-11T00:00:00Z")];
  const part = evaluate({ rides, entries }).devices[0].parts.find((p) => p.item.id === "c");
  assert.deepEqual(part.lastService, { date: "2026-03-01", km: 40 });
  assert.equal(part.totalKm, 210);
  assert.equal(evaluate().devices[0].parts[0].lastService, null);
});

test("evaluateEquipment: Fahrten nicht geladen → überall unbekannt, nichts gezählt", () => {
  const { devices, dueCount, soonCount } = evaluate({ rides: null });
  assert.equal(devices[0].totalKm, null);
  assert.equal(devices[0].parts.find((p) => p.item.id === "c").status, "unknown");
  assert.deepEqual([dueCount, soonCount], [0, 0]);
});

test("evaluateEquipment: Lager, Schuhe und Ausgemustertes getrennt", () => {
  const stock = { ...chain, id: "lager", parentId: null };
  const gone = { ...chain, id: "weg", retiredAt: "2026-05-01" };
  const shoe = { id: "shoe", kind: "shoe", activeFrom: "2026-01-01" };
  const limit = { id: "i2", equipmentId: "shoe", task: "replace", basis: "km", value: 10 };
  const result = evaluate({
    equipment: [bike, chain, stock, gone, shoe],
    intervals: [lube, limit, { ...lube, id: "i3", equipmentId: "lager", value: 1 }],
    rides: [ride("2026-02-01", 20, { sport: "run" })],
  });
  assert.deepEqual(result.stock.map((s) => s.item.id), ["lager"]);
  assert.deepEqual(result.devices[0].parts.map((p) => p.item.id), ["c"]);
  assert.deepEqual(result.shoes.map((s) => [s.item.id, s.status]), [["shoe", "due"]]);
  assert.equal(result.dueCount, 1); // nur der Schuh, das Lagerteil zählt nicht
});

test("evaluateEquipment: verschobenes Intervall ist gekennzeichnet, bis ein Service kommt", () => {
  const postponed = { ...lube, postponedAt: "2026-12-01T00:00:00Z", postponedExtraKm: 100 };
  const [interval] = evaluate({ intervals: [postponed] }).devices[0].parts[0].intervals;
  assert.equal(interval.postponed, true);
  assert.equal(interval.result.status, "ok");
  const entry = {
    bikeId: "b",
    servicedOn: "2026-01-15",
    createdAt: "2026-12-20T00:00:00Z",
    items: [{ equipmentId: "c", task: "lubricate", resetsIntervalId: "i1" }],
  };
  const after = evaluate({ intervals: [postponed], entries: [entry] });
  assert.equal(after.devices[0].parts[0].intervals[0].postponed, false);
});

test("evaluateEquipment: Lagerteil behält seine km, ein Ausbau ist kein Service", () => {
  const swap = {
    bikeId: "b",
    servicedOn: "2026-03-01",
    createdAt: "2026-03-01T12:00:00Z",
    items: [{ equipmentId: "c", task: "replace", removedTo: "stock", installedId: "neu" }],
  };
  const fresh = { ...chain, id: "neu", installedAt: "2026-03-01" };
  const result = evaluate({
    equipment: [bike, { ...chain, parentId: null }, fresh],
    entries: [swap],
    rides: [ride("2026-02-01", 170), ride("2026-03-05", 40)],
  });
  assert.deepEqual(result.stock.map((s) => [s.item.id, s.totalKm, s.lastService]), [["c", 170, null]]);
  assert.deepEqual(result.devices[0].parts.map((p) => [p.item.id, p.totalKm]), [["neu", 40]]);
});

test("odometerReader: km-Stand eines Geräts an einem Tag, dieser Tag zählt mit", () => {
  const rides = [ride("2026-02-01", 170.4), ride("2026-03-05", 40)];
  const at = odometerReader({ ...bike, startKm: 1000 }, [{ ...bike, startKm: 1000 }, chain], rides, {});
  assert.deepEqual([at("2026-01-31"), at("2026-02-01"), at(TODAY)], [1000, 1170, 1210]);
  assert.equal(odometerReader(bike, [bike], null, {})(TODAY), null);
});

test("umgehängte Fahrten zählen beim neuen Rad, auch bei Tacho-Stand und Start-km", () => {
  const road = { id: "r", kind: "bike", isDefault: false };
  const rides = [ride("2026-02-01", 100), ride("2026-02-02", 30)];
  const overrides = { "2026-02-02-30": "r" };
  const { devices } = evaluate({ equipment: [bike, road, chain], rides, overrides });
  assert.deepEqual(
    devices.map(({ item, totalKm }) => [item.id, totalKm]),
    [["b", 100], ["r", 30]]
  );
  assert.equal(odometerReader(bike, [bike, road], rides, overrides)(TODAY), 100);
  assert.equal(recordedKmOn(road, [bike, road], rides, overrides), 30);
});

test("recordedKmOn: nur Fahrten ab dem Kauf, Rolle zählt nicht mit", () => {
  const rides = [
    ride("2025-12-01", 50),
    ride("2026-02-01", 100),
    ride("2026-02-02", 30, { indoor: true }),
    ride("2026-02-03", 10, { sport: "run" }),
  ];
  const candidate = { id: "neu", kind: "bike", isDefault: true, installedAt: "2026-01-01" };
  assert.equal(recordedKmOn(candidate, [], rides, {}), 100);
  assert.equal(recordedKmOn({ ...candidate, isDefault: false }, [bike], rides, {}), 0);
  // schon angelegtes Rad: die neue Fassung ersetzt die alte Zeile
  assert.equal(recordedKmOn({ ...bike, installedAt: "2026-01-01" }, [bike], rides, {}), 100);
  assert.equal(recordedKmOn(candidate, [], null, {}), null);
});

test("startKmFromOdometer: nur, was das Dashboard nicht selbst gezählt hat", () => {
  assert.equal(startKmFromOdometer(3500, 1200), 2300);
  assert.equal(startKmFromOdometer(1000, 1200), 0);
  assert.equal(startKmFromOdometer(null, 1200), 0);
  assert.equal(startKmFromOdometer(3500, 1200.44), 2300);
});

const NOW = "2026-12-29T10:00:00.000Z";

test("postponePatch: km zählen ab heute, wenn schon überfällig, sonst ab Fälligkeit", () => {
  const overdue = { km: 260, days: 10, since: "2026-12-19" };
  assert.deepEqual(postponePatch(lube, overdue, { addKm: 100 }, TODAY, NOW), {
    postponedAt: NOW,
    postponedExtraKm: 160,
    postponedUntil: null,
  });
  const early = { km: 150, days: 10, since: "2026-12-19" };
  assert.equal(postponePatch(lube, early, { addKm: 100 }, TODAY, NOW).postponedExtraKm, 100);
});

test("postponePatch: Tage ab heute bzw. ab Fälligkeit, oder festes Datum", () => {
  const yearly = { id: "d", equipmentId: "s", task: "grease", basis: "days", value: 30 };
  const overdue = { km: 0, days: 60, since: "2026-10-30" };
  assert.equal(postponePatch(yearly, overdue, { addDays: 7 }, TODAY, NOW).postponedUntil, "2027-01-05");
  const early = { km: 0, days: 28, since: "2026-12-01" };
  assert.equal(postponePatch(yearly, early, { addDays: 7 }, TODAY, NOW).postponedUntil, "2027-01-07");
  assert.deepEqual(postponePatch(yearly, early, { until: "2027-03-01" }, TODAY, NOW), {
    postponedAt: NOW,
    postponedExtraKm: null,
    postponedUntil: "2027-03-01",
  });
});

test("postponePatch: null, wenn es nichts verschiebt", () => {
  const yearly = { id: "d", equipmentId: "s", task: "grease", basis: "days", value: 30 };
  const early = { km: 0, days: 28, since: "2026-12-01" };
  assert.equal(postponePatch(yearly, early, { until: "2026-12-30" }, TODAY, NOW), null); // vor Fälligkeit
  assert.equal(postponePatch(yearly, early, { until: "" }, TODAY, NOW), null);
  assert.equal(postponePatch(lube, { km: null, days: 1, since: null }, { addKm: 50 }, TODAY, NOW), null);
  assert.equal(postponePatch(lube, { km: 10, days: 1, since: null }, { addKm: 0 }, TODAY, NOW), null);
  assert.equal(postponePatch(yearly, { km: 0, days: null, since: null }, { addDays: 7 }, TODAY, NOW), null);
});
