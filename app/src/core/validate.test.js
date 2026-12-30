/* Tests: Laufzeit-Schema-Validierung (core/validate.js) */

import { test } from "vitest";
import assert from "node:assert/strict";
import { checkObject, validateRidesPayload, RIDE_SCHEMA } from "./validate.js";

const validRide = { date: "2026-07-01", name: "Z2 Lang", km: 85.2, hf: 140, weather: { temp: 20 } };

test("checkObject: gültiges Objekt liefert keine Probleme", () => {
  assert.deepEqual(checkObject(validRide, RIDE_SCHEMA, "ride"), []);
});

test("checkObject meldet falsche Typen mit Feldpfad", () => {
  const problems = checkObject({ date: "2026-07-01", km: "85" }, RIDE_SCHEMA, "ride");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /ride\.km/);
  assert.match(problems[0], /number\?/);
});

test("checkObject: Pflichtfeld null → Problem, optionales null → ok", () => {
  const problems = checkObject({ date: null, km: null }, RIDE_SCHEMA, "ride");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /ride\.date/);
});

test("validateRidesPayload: intaktes Payload → keine Probleme", () => {
  const payload = {
    rides: [validRide],
    wellness: [{ date: "2026-07-01", sleepHours: 7.2 }],
    updated: "2026-07-01T06:00:00Z",
  };
  assert.deepEqual(validateRidesPayload(payload), []);
});

test("validateRidesPayload: fehlende oder leere rides sind fatal", () => {
  assert.ok(validateRidesPayload({}).some((p) => p.startsWith("payload.rides")));
  assert.ok(validateRidesPayload({ rides: [] }).some((p) => p.startsWith("payload.rides")));
  assert.ok(validateRidesPayload(null).length > 0);
});

test("validateRidesPayload prüft Stichprobe der ersten Einträge", () => {
  const payload = { rides: [{ date: 123 }, validRide] };
  const problems = validateRidesPayload(payload);
  assert.ok(problems.some((p) => p.startsWith("rides[0].date")));
});

test("validateRidesPayload: ftp / ftpPublic / ftpHistory sind gültige Felder (0025)", () => {
  const payload = {
    rides: [validRide],
    ftp: 193,
    ftpPublic: true,
    ftpHistory: [{ id: "ramp-2026-06-12", ftpWatt: 193, validFrom: "2026-06-12", source: "ramp-test" }],
  };
  assert.deepEqual(validateRidesPayload(payload), []);
});

test("checkObject: sport-Enum — gültige Werte ok, fehlend ok, Abweichung gemeldet (Fahrplan 10)", () => {
  for (const sport of ["ride", "run", "swim", "other"]) {
    assert.deepEqual(checkObject({ ...validRide, sport }, RIDE_SCHEMA, "ride"), []);
  }
  // Optional: fehlendes Feld ist kein Problem
  assert.deepEqual(checkObject(validRide, RIDE_SCHEMA, "ride"), []);
  // Unbekannter Wert → Warnung (nicht fatal), mit Wert im Text
  const problems = checkObject({ ...validRide, sport: "kayak" }, RIDE_SCHEMA, "ride");
  assert.equal(problems.length, 1);
  assert.match(problems[0], /ride\.sport/);
  assert.match(problems[0], /"kayak"/);
});

test("checkObject: indoor — true/false ok, fehlend ok, Text gemeldet (Fahrplan 35 E3)", () => {
  for (const ride of [{ ...validRide, indoor: true }, { ...validRide, indoor: false }, validRide]) {
    assert.deepEqual(checkObject(ride, RIDE_SCHEMA, "ride"), []);
  }
  const problems = checkObject({ ...validRide, indoor: "true" }, RIDE_SCHEMA, "ride");
  assert.deepEqual(problems, ["ride.indoor: erwartet boolean?, erhalten string"]);
});

test("validateRidesPayload: sport-Abweichung ist eine Warnung, kein SCHEMA-Fatal", () => {
  const problems = validateRidesPayload({ rides: [{ ...validRide, sport: "kayak" }] });
  assert.ok(problems.some((p) => p.startsWith("rides[0].sport")));
  assert.ok(!problems.some((p) => p.startsWith("payload.rides")));
});

test("validateRidesPayload: falscher Typ bei ftpPublic / ftpHistory-Eintrag wird gemeldet", () => {
  const bad = validateRidesPayload({ rides: [validRide], ftpPublic: "ja" });
  assert.ok(bad.some((p) => p.startsWith("payload.ftpPublic")));

  const badEntry = validateRidesPayload({
    rides: [validRide],
    ftpHistory: [{ id: "ramp-x", ftpWatt: "193", validFrom: "2026-06-12" }],
  });
  assert.ok(badEntry.some((p) => p.startsWith("ftpHistory[0].ftpWatt")));
});
