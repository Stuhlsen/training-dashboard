/* Tests: core/equipment-wear.js — Verschleiß-Routing, km-Zähler, Intervall-
   und Teil-Status (Fahrplan 35 E2, Verträge V3 + V4). */

import { describe, test } from "vitest";
import assert from "node:assert/strict";
import {
  assignableEquipment,
  buildKmLedger,
  buildMountHistory,
  equipmentFor,
  flattenServiceEntries,
  intervalStatus,
  intervalUsage,
  intervalsResetBy,
  itemStatus,
  totalKmOf,
  wearTargets,
  withRideKeys,
} from "./equipment-wear.js";

const bike = (id, extra = {}) => ({ id, kind: "bike", isDefault: false, startKm: 0, ...extra });
const part = (id, partType, parentId, extra = {}) => ({
  id,
  kind: "part",
  partType,
  parentId,
  installedAt: "2026-01-01",
  startKm: 0,
  ...extra,
});
const shoe = (id, activeFrom, extra = {}) => ({
  id,
  kind: "shoe",
  activeFrom,
  startKm: 0,
  ...extra,
});
const ride = (dateISO, km, extra = {}) => ({ dateISO, km, activityId: `a-${dateISO}`, ...extra });

const GRAVEL = bike("gravel", { isDefault: true });
const ROAD = bike("road");
const GRAVEL_PARTS = [
  part("chain", "chain", "gravel"),
  part("cassette", "cassette", "gravel"),
  part("tire-rear", "tire_rear", "gravel"),
  part("freehub", "freehub", "gravel"),
  part("tire-front", "tire_front", "gravel"),
  part("pads", "brake_pads_front", "gravel"),
];
const trainer = (trainerType, extra = {}) => ({
  id: "trainer",
  kind: "trainer",
  trainerType,
  mountedBikeId: "gravel",
  isDefault: true,
  startKm: 0,
  ...extra,
});
const COG = part("cog", "cog", "trainer");
// Kurzform: Kilometerbuch bauen und gleich ablesen.
const totalKm = (item, rides, inventory, overrides, history) =>
  totalKmOf(item, buildKmLedger(rides, inventory, overrides, history));
const usageOf = (iv, item, rides, inventory, items, overrides, history, today) =>
  intervalUsage(iv, item, buildKmLedger(rides, inventory, overrides, history), items, today);
const sorted = (ids) => [...ids].sort();

describe("wearTargets: welche Teile bekommen die km (V3)", () => {
  const indoor = ride("2026-03-01", 30, { indoor: true });

  test("draußen: Rad und alle verbauten Teile", () => {
    const got = wearTargets(
      ride("2026-03-01", 50),
      [GRAVEL, ROAD, ...GRAVEL_PARTS, part("x", "chain", "road")],
      {}
    );
    assert.deepEqual(sorted(got), sorted(["gravel", ...GRAVEL_PARTS.map((p) => p.id)]));
  });

  test("indoor, Direktantrieb: nur Antrieb des montierten Rads + Teile der Rolle", () => {
    const got = wearTargets(indoor, [GRAVEL, ...GRAVEL_PARTS, trainer("direct_drive"), COG], {});
    assert.deepEqual(sorted(got), ["chain", "cog", "trainer"]);
  });

  test("indoor, Hinterrad auf der Rolle: Antrieb, Kassette und Hinterrad", () => {
    const got = wearTargets(indoor, [GRAVEL, ...GRAVEL_PARTS, trainer("wheel_on"), COG], {});
    assert.deepEqual(sorted(got), ["cassette", "chain", "cog", "freehub", "tire-rear", "trainer"]);
  });

  test("indoor, Smart-Bike: nur die eigenen Teile", () => {
    const smart = { id: "smart", kind: "smart_bike", isDefault: true, startKm: 0 };
    const got = wearTargets(
      indoor,
      [GRAVEL, ...GRAVEL_PARTS, smart, part("own", "pedals", "smart")],
      {}
    );
    assert.deepEqual(sorted(got), ["own", "smart"]);
  });

  test("indoor ohne Gerät: niemand", () => {
    assert.deepEqual(wearTargets(indoor, [GRAVEL, ...GRAVEL_PARTS], {}), []);
  });

  test("Rolle ohne montiertes Rad: nur die Rolle selbst", () => {
    const got = wearTargets(
      indoor,
      [GRAVEL, ...GRAVEL_PARTS, trainer("direct_drive", { mountedBikeId: null }), COG],
      {}
    );
    assert.deepEqual(sorted(got), ["cog", "trainer"]);
  });

  test("Rolle ohne Typ: rechnet wie Direktantrieb, der Antrieb verschleißt immer", () => {
    const got = wearTargets(indoor, [GRAVEL, ...GRAVEL_PARTS, trainer(null), COG], {});
    assert.deepEqual(sorted(got), ["chain", "cog", "trainer"]);
  });

  test("fehlt `indoor`, zählt die Fahrt als draußen", () => {
    const got = wearTargets(ride("2026-03-01", 50), [GRAVEL, trainer("direct_drive")], {});
    assert.deepEqual(got, ["gravel"]);
  });

  test("die Zuordnung an der Fahrt schlägt das Standardrad", () => {
    const got = wearTargets(ride("2026-03-01", 50), [GRAVEL, ROAD, ...GRAVEL_PARTS], {
      "a-2026-03-01": "road",
    });
    assert.deepEqual(got, ["road"]);
  });

  test("Zuordnung auf ein gelöschtes Gerät: es gilt wieder der Standard", () => {
    assert.deepEqual(wearTargets(ride("2026-03-01", 50), [GRAVEL], { "a-2026-03-01": "weg" }), [
      "gravel",
    ]);
  });

  test("eine Radfahrt landet nie auf einem Schuh, ein Lauf nie auf einem Rad", () => {
    const inventory = [GRAVEL, shoe("s", "2026-01-01")];
    assert.deepEqual(wearTargets(ride("2026-03-01", 50), inventory, { "a-2026-03-01": "s" }), [
      "gravel",
    ]);
    assert.deepEqual(
      wearTargets(ride("2026-03-01", 9, { sport: "run" }), inventory, { "a-2026-03-01": "gravel" }),
      ["s"]
    );
  });

  test("Schwimmen und Sonstiges verschleißen nichts", () => {
    assert.deepEqual(wearTargets(ride("2026-03-01", 2, { sport: "swim" }), [GRAVEL], {}), []);
    assert.deepEqual(wearTargets(ride("2026-03-01", 2, { sport: "other" }), [GRAVEL], {}), []);
  });

  test("Lagerteil bekommt nichts, auch nicht vom Standardrad", () => {
    assert.deepEqual(
      wearTargets(ride("2026-03-01", 50), [GRAVEL, part("spare", "chain", null)], {}),
      ["gravel"]
    );
  });

  test("Einbautag zählt mit, der Tag davor nicht", () => {
    const inventory = [GRAVEL, part("chain", "chain", "gravel", { installedAt: "2026-03-01" })];
    assert.deepEqual(wearTargets(ride("2026-02-28", 50), inventory, {}), ["gravel"]);
    assert.deepEqual(wearTargets(ride("2026-03-01", 50), inventory, {}), ["gravel", "chain"]);
  });

  test("ausgemustert: ab diesem Datum zählt nichts mehr", () => {
    const inventory = [
      { ...GRAVEL, retiredAt: "2026-04-01" },
      part("chain", "chain", "gravel", { retiredAt: "2026-03-10" }),
    ];
    assert.deepEqual(wearTargets(ride("2026-03-09", 50), inventory, {}), ["gravel", "chain"]);
    assert.deepEqual(wearTargets(ride("2026-03-10", 50), inventory, {}), ["gravel"]);
    assert.deepEqual(wearTargets(ride("2026-04-01", 50), inventory, {}), []);
  });

  test("Schuhwechsel: es zählt der zuletzt in Gebrauch genommene Schuh", () => {
    const shoes = [shoe("alt", "2026-01-01"), shoe("neu", "2026-05-01"), shoe("ohne-datum", null)];
    const run = (d) => ride(d, 10, { sport: "run" });
    assert.deepEqual(wearTargets(run("2025-12-31"), shoes, {}), []);
    assert.deepEqual(wearTargets(run("2026-04-30"), shoes, {}), ["alt"]);
    assert.deepEqual(wearTargets(run("2026-05-01"), shoes, {}), ["neu"]);
    assert.deepEqual(wearTargets(run("2026-06-01"), shoes, { "a-2026-06-01": "alt" }), ["alt"]);
  });

  test("ausgemusterter Schuh: der andere übernimmt wieder", () => {
    const shoes = [
      shoe("alt", "2026-01-01"),
      shoe("neu", "2026-05-01", { retiredAt: "2026-06-01" }),
    ];
    assert.deepEqual(wearTargets(ride("2026-06-01", 10, { sport: "run" }), shoes, {}), ["alt"]);
  });
});

describe("Fahrt umhängen: Zuordnung und Auswahl (E6)", () => {
  const outdoor = ride("2026-03-01", 50);
  const run = ride("2026-03-01", 10, { sport: "run" });
  const ids = (items) => items.map((item) => item.id);

  test("equipmentFor: von Hand Zugeordnetes, sonst der Standard, sonst nichts", () => {
    const inventory = [GRAVEL, ROAD, trainer("direct_drive")];
    assert.equal(equipmentFor(outdoor, inventory, {})?.id, "gravel");
    assert.equal(equipmentFor(outdoor, inventory, { "a-2026-03-01": "road" })?.id, "road");
    assert.equal(equipmentFor({ ...outdoor, indoor: true }, inventory, {})?.id, "trainer");
    assert.equal(equipmentFor(outdoor, [ROAD], {}), undefined);
    assert.equal(equipmentFor({ ...outdoor, sport: "swim" }, inventory, {}), undefined);
  });

  test("assignableEquipment: Räder und Rollen für Fahrten, Schuhe für Läufe, nie Teile", () => {
    const inventory = [GRAVEL, ROAD, trainer("direct_drive"), COG, shoe("s", "2026-01-01")];
    assert.deepEqual(ids(assignableEquipment(outdoor, inventory)), ["gravel", "road", "trainer"]);
    assert.deepEqual(ids(assignableEquipment(run, inventory)), ["s"]);
    assert.deepEqual(assignableEquipment({ ...outdoor, sport: "swim" }, inventory), []);
  });

  test("assignableEquipment: nur, was es an dem Tag schon und noch gab", () => {
    const inventory = [
      bike("zu-neu", { installedAt: "2026-03-02" }),
      bike("weg", { retiredAt: "2026-03-01" }),
      bike("spaeter-weg", { installedAt: "2026-03-01", retiredAt: "2026-03-02" }),
      shoe("neu", "2026-04-01"),
    ];
    assert.deepEqual(ids(assignableEquipment(outdoor, inventory)), ["spaeter-weg"]);
    assert.deepEqual(assignableEquipment(run, inventory), []);
  });
});

describe("withRideKeys: Schlüssel wie im Sync (training-store.js)", () => {
  test("Activity-ID, sonst Quelle-Datum-Nummer am Tag; Eingabe bleibt unverändert", () => {
    const rides = [
      { dateISO: "2026-01-01", date: "2026-01-01", activityId: "i1", km: 1 },
      { dateISO: "2025-01-01", date: "2025-01-01", dataSource: "notion", km: 1 },
      { dateISO: "2025-01-01", date: "2025-01-01", dataSource: "notion", km: 1 },
      { dateISO: "2025-01-02", km: 1 },
      { dateISO: "2026-01-01", date: "2026-01-01", activityId: "i1", km: 1 },
    ];
    assert.deepEqual(
      withRideKeys(rides).map((r) => r.rideKey),
      ["i1", "notion-2025-01-01-1", "notion-2025-01-01-2", "src-2025-01-02-1", "i1~2"]
    );
    assert.equal("rideKey" in rides[0], false);
  });

  test("Zuordnung trifft bei zwei Fahrten am Tag nur die gemeinte", () => {
    const rides = [
      { dateISO: "2025-01-01", dataSource: "notion", km: 10 },
      { dateISO: "2025-01-01", dataSource: "notion", km: 25 },
    ];
    assert.equal(totalKm(ROAD, rides, [GRAVEL, ROAD], { "notion-2025-01-01-2": "road" }), 25);
  });
});

const entry = (id, servicedOn, items, extra = {}) => ({
  id,
  bikeId: "gravel",
  servicedOn,
  createdAt: `${servicedOn}T18:00:00+00:00`,
  voidedAt: null,
  items,
  ...extra,
});
const swap = (oldId, newId, removedTo = "stock") => ({
  equipmentId: oldId,
  task: "replace",
  removedTo,
  installedId: newId,
  resetsIntervalId: null,
});

describe("Einbau-Historie und Gesamt-km", () => {
  const rides = [
    ride("2026-02-01", 100),
    ride("2026-03-01", 40),
    ride("2026-04-01", null),
    ride("2026-05-01", 60),
  ];

  test("Gesamt-km = Start-km + alle Fahrten seit Einbau; fehlende km zählen als 0", () => {
    const chain = part("chain", "chain", "gravel", { startKm: 500, installedAt: "2026-02-15" });
    assert.equal(totalKm(chain, rides, [GRAVEL, chain], {}), 600);
  });

  test("Fahrten nicht geladen: null statt 0", () => {
    assert.equal(totalKm(GRAVEL, null, [GRAVEL], {}), null);
  });

  test("Tausch: am Tauschtag zählt das neue Teil, das alte im Lager steht still", () => {
    const items = flattenServiceEntries([entry("e1", "2026-03-01", [swap("old", "new")])]);
    const old = part("old", "chain", null);
    const fresh = part("new", "chain", "gravel", { installedAt: "2026-03-01" });
    const inventory = [GRAVEL, old, fresh];
    const history = buildMountHistory(inventory, items);
    assert.equal(totalKm(old, rides, inventory, {}, history), 100);
    assert.equal(totalKm(fresh, rides, inventory, {}, history), 100);
  });

  test("Teil wechselt das Rad: jede Zeit zählt am richtigen Rad", () => {
    // chain: Gravel bis 01.03., Lager, ab 01.05. am Rennrad
    const chain = part("chain", "chain", "road");
    const inventory = [GRAVEL, ROAD, chain];
    const items = flattenServiceEntries([
      entry("e2", "2026-05-01", [swap(null, "chain", null)], { bikeId: "road" }),
      entry("e1", "2026-03-01", [swap("chain", null)]),
    ]);
    const history = buildMountHistory(inventory, items);
    assert.deepEqual(history.chain, [
      { parentId: "gravel", from: "2026-01-01", to: "2026-03-01" },
      { parentId: "road", from: "2026-05-01", to: null },
    ]);
    const overrides = { "a-2026-05-01": "road" };
    assert.equal(totalKm(chain, rides, inventory, overrides, history), 160);
  });

  test("ausgebaut und am selben Tag woanders eingebaut", () => {
    const chain = part("chain", "chain", "road");
    const items = flattenServiceEntries([
      // neueste zuerst, wie das Servicebuch lädt
      entry("e2", "2026-03-01", [swap(null, "chain", null)], {
        bikeId: "road",
        createdAt: "2026-03-01T09:00:00+00:00",
      }),
      entry("e1", "2026-03-01", [swap("chain", null)], { createdAt: "2026-03-01T08:00:00+00:00" }),
    ]);
    assert.deepEqual(buildMountHistory([GRAVEL, ROAD, chain], items).chain, [
      { parentId: "gravel", from: "2026-01-01", to: "2026-03-01" },
      { parentId: "road", from: "2026-03-01", to: null },
    ]);
  });

  test("ohne Tausch-Eintrag gilt die Zeile: Rad und Einbaudatum", () => {
    const items = flattenServiceEntries([
      entry("e1", "2026-03-01", [{ equipmentId: "chain", task: "lubricate" }]),
    ]);
    assert.deepEqual(buildMountHistory([GRAVEL, GRAVEL_PARTS[0]], items).chain, [
      { parentId: "gravel", from: "2026-01-01", to: null },
    ]);
  });

  test("Teil an Ort und Stelle erneuert (kein Ausbau, kein neues Teil): bleibt verbaut", () => {
    const sealant = part("s", "sealant", "gravel");
    const items = flattenServiceEntries([entry("e1", "2026-03-01", [swap("s", null, null)])]);
    assert.deepEqual(buildMountHistory([GRAVEL, sealant], items).s, [
      { parentId: "gravel", from: "2026-01-01", to: null },
    ]);
  });

  test("ohne Eintrag umgehängt: ab dem letzten bekannten Datum gilt das Rad aus der Zeile", () => {
    const chain = part("chain", "chain", "road", { installedAt: "2026-04-15" });
    const items = flattenServiceEntries([entry("e1", "2026-03-01", [swap(null, "chain", null)])]);
    assert.deepEqual(buildMountHistory([GRAVEL, ROAD, chain], items).chain, [
      { parentId: "gravel", from: "2026-03-01", to: "2026-04-15" },
      { parentId: "road", from: "2026-04-15", to: null },
    ]);
  });

  test("Aus- und Einbau in EINEM Vorgang: die Reihenfolge der Positionen ist egal", () => {
    const chain = part("chain", "chain", "gravel");
    const positions = [swap(null, "chain", null), swap("chain", null)];
    for (const items of [positions, [...positions].reverse()]) {
      const history = buildMountHistory(
        [GRAVEL, chain],
        flattenServiceEntries([entry("e1", "2026-03-01", items)])
      );
      assert.equal(totalKm(chain, rides, [GRAVEL, chain], {}, history), 200);
    }
  });

  test("Wiedereinbau nicht eingetragen: bis zum nächsten Ausbau zählt das Rad aus diesem Eintrag", () => {
    const chain = part("chain", "chain", null);
    const items = flattenServiceEntries([
      entry("e1", "2026-02-10", [swap("chain", null)]),
      entry("e2", "2026-04-10", [swap("chain", null)], { bikeId: "road" }),
    ]);
    assert.deepEqual(buildMountHistory([GRAVEL, ROAD, chain], items).chain, [
      { parentId: "gravel", from: "2026-01-01", to: "2026-02-10" },
      { parentId: "road", from: "2026-02-10", to: "2026-04-10" },
    ]);
  });

  test("stornierter Tausch zählt nicht", () => {
    const chain = part("chain", "chain", "gravel");
    const items = flattenServiceEntries([
      entry("e1", "2026-03-01", [swap("chain", "x")], { voidedAt: "2026-03-02T00:00:00Z" }),
    ]);
    assert.deepEqual(items, []);
    assert.equal(
      totalKm(chain, rides, [GRAVEL, chain], {}, buildMountHistory([GRAVEL, chain], items)),
      200
    );
  });
});

const interval = (extra = {}) => ({
  id: "i1",
  equipmentId: "chain",
  task: "lubricate",
  basis: "km",
  value: 200,
  postponedUntil: null,
  postponedExtraKm: null,
  postponedAt: null,
  ...extra,
});
const reset = (servicedOn, intervalId = "i1", extra = {}) =>
  entry(
    `r-${servicedOn}`,
    servicedOn,
    [{ equipmentId: "chain", task: "lubricate", resetsIntervalId: intervalId }],
    extra
  );

describe("intervalUsage: Stand seit dem letzten Service", () => {
  const chain = part("chain", "chain", "gravel", { startKm: 1500, installedAt: "2026-01-10" });
  const inventory = [GRAVEL, chain];
  const rides = [ride("2026-01-15", 80), ride("2026-02-01", 100), ride("2026-03-01", 40)];
  const usage = (iv, items = [], r = rides) =>
    usageOf(iv, chain, r, inventory, items, {}, undefined, "2026-03-11");

  test("ohne Service: ab Einbau", () => {
    assert.deepEqual(usage(interval()), {
      km: 220,
      days: 60,
      since: "2026-01-10",
      lastResetAt: null,
      missingHistoryBefore: "2026-01-15",
    });
  });

  test("Start-km zählen nur bei Verschleiß, nicht beim Schmieren", () => {
    assert.equal(usage(interval({ task: "replace" })).km, 1720);
    assert.equal(usage(interval({ task: "check_wear" })).km, 1720);
    assert.equal(usage(interval({ task: "measure_thickness" })).km, 1720);
    assert.equal(usage(interval({ task: "lubricate" })).km, 220);
  });

  test("nach Service: neu ab 0, auch ohne Start-km; die Fahrt am Servicetag zählt davor", () => {
    const got = usage(
      interval({ task: "check_wear" }),
      flattenServiceEntries([reset("2026-02-01")])
    );
    assert.equal(got.km, 40);
    assert.equal(got.days, 38);
    assert.equal(got.since, "2026-02-01");
    assert.equal(got.missingHistoryBefore, null);
  });

  test("es gilt der jüngste Service, egal in welcher Reihenfolge eingetragen", () => {
    const items = flattenServiceEntries([reset("2026-02-20"), reset("2026-01-20")]);
    assert.equal(usage(interval(), items).since, "2026-02-20");
  });

  test("Storno: der Zählstart fällt auf den Eintrag davor", () => {
    const items = flattenServiceEntries([
      reset("2026-01-20"),
      reset("2026-02-20", "i1", { voidedAt: "2026-02-21T08:00:00Z" }),
    ]);
    assert.equal(usage(interval(), items).since, "2026-01-20");
  });

  test("Service an einem anderen Intervall setzt nicht zurück", () => {
    assert.equal(
      usage(interval(), flattenServiceEntries([reset("2026-02-20", "i2")])).since,
      "2026-01-10"
    );
  });

  test("Gesamt-km laufen über den Service hinweg weiter", () => {
    assert.equal(totalKm(chain, rides, inventory, {}), 1720);
  });

  test("Fahrten nicht geladen: km null", () => {
    const got = usage(interval(), [], null);
    assert.equal(got.km, null);
    assert.equal(got.missingHistoryBefore, null);
  });

  test("keine Lücke, wenn die Fahrten vor den Einbau zurückreichen", () => {
    assert.equal(
      usage(interval(), [], [ride("2025-12-01", 5), ...rides]).missingHistoryBefore,
      null
    );
  });

  test("ohne Einbaudatum: Tage unbekannt, km ab der ersten Fahrt", () => {
    const undated = { ...chain, installedAt: null };
    const got = usageOf(
      interval(),
      undated,
      rides,
      [GRAVEL, undated],
      [],
      {},
      undefined,
      "2026-03-11"
    );
    assert.deepEqual(got, {
      km: 220,
      days: null,
      since: null,
      lastResetAt: null,
      missingHistoryBefore: "2026-01-15",
    });
  });

  test("Schuh: gezählt wird ab `activeFrom`", () => {
    const s = shoe("s", "2026-02-01", { startKm: 30 });
    const runs = [
      ride("2026-01-15", 5, { sport: "run" }),
      ride("2026-02-01", 12, { sport: "run" }),
    ];
    const got = usageOf(
      interval({ equipmentId: "s", task: "replace", value: 600 }),
      s,
      runs,
      [s],
      [],
      {},
      undefined,
      "2026-02-03"
    );
    assert.equal(got.km, 42);
    assert.equal(got.days, 2);
  });
});

test("Schuh später eingetragen als benutzt: es gilt die Benutzung, nicht das Eintragen", () => {
  const s = shoe("s", "2026-02-01", { installedAt: "2026-03-01" });
  const run = ride("2026-02-01", 12, { sport: "run" });
  const got = usageOf(
    interval({ equipmentId: "s", task: "replace" }),
    s,
    [run],
    [s],
    [],
    {},
    undefined,
    "2026-03-03"
  );
  assert.equal(got.since, "2026-02-01");
  assert.equal(got.days, 30);
});

describe("intervalStatus: fällig, bald, ok", () => {
  const use = (extra) => ({
    km: 0,
    days: 0,
    since: "2026-01-01",
    lastResetAt: null,
    missingHistoryBefore: null,
    ...extra,
  });

  test("Grenzen liegen genau bei 80 % und 100 %", () => {
    const at = (km) => intervalStatus(interval(), use({ km })).status;
    assert.equal(at(159.9), "ok");
    assert.equal(at(160), "soon");
    assert.equal(at(199.9), "soon");
    assert.equal(at(200), "due");
  });

  test("km-Intervall: Anteil und Rest, überzogen wird negativ", () => {
    assert.deepEqual(intervalStatus(interval(), use({ km: 50 })), {
      status: "ok",
      share: 0.25,
      remaining: { km: 150 },
    });
    assert.deepEqual(intervalStatus(interval(), use({ km: 300 })), {
      status: "due",
      share: 1.5,
      remaining: { km: -100 },
    });
  });

  test("Tage-Intervall", () => {
    const iv = interval({ basis: "days", value: 60 });
    assert.deepEqual(intervalStatus(iv, use({ days: 48 })), {
      status: "soon",
      share: 0.8,
      remaining: { days: 12 },
    });
  });

  test("Fahrten nicht geladen: unbekannt, auch bei Tagen (ein Bild für die ganze Seite)", () => {
    assert.deepEqual(intervalStatus(interval(), use({ km: null })), {
      status: "unknown",
      share: 0,
      remaining: {},
    });
    assert.equal(
      intervalStatus(interval({ basis: "days", value: 60 }), use({ km: null, days: 90 })).status,
      "unknown"
    );
  });

  test("Tage ohne Startdatum und Fahrstunden: unbekannt", () => {
    assert.equal(
      intervalStatus(interval({ basis: "days", value: 60 }), use({ days: null, since: null }))
        .status,
      "unknown"
    );
    assert.equal(
      intervalStatus(interval({ basis: "hours", value: 50 }), use({ km: 10 })).status,
      "unknown"
    );
  });

  test("Verschiebung in km wirkt", () => {
    const iv = interval({ postponedExtraKm: 100, postponedAt: "2026-02-01T10:00:00Z" });
    assert.deepEqual(intervalStatus(iv, use({ km: 210 })), {
      status: "ok",
      share: 0.7,
      remaining: { km: 90 },
    });
  });

  test("Verschiebung auf ein Datum wirkt und läuft an dem Tag ab", () => {
    const iv = interval({
      basis: "days",
      value: 30,
      postponedUntil: "2026-02-10",
      postponedAt: "2026-01-31T10:00:00Z",
    });
    assert.equal(intervalStatus(iv, use({ days: 31 })).status, "ok"); // 31 von 40 Tagen
    assert.deepEqual(intervalStatus(iv, use({ days: 31 })).remaining, { days: 9 });
    assert.equal(intervalStatus(iv, use({ days: 40 })).status, "due");
  });

  test("ein früheres Datum verkürzt das Intervall nie", () => {
    const iv = interval({
      basis: "days",
      value: 30,
      postponedUntil: "2026-01-05",
      postponedAt: "2026-01-02T10:00:00Z",
    });
    assert.equal(intervalStatus(iv, use({ days: 10 })).status, "ok");
  });

  test("die Verschiebung erlischt mit dem nächsten Service, auch am selben Tag", () => {
    const iv = interval({ postponedExtraKm: 100, postponedAt: "2026-02-01T10:00:00Z" });
    const later = use({ km: 210, lastResetAt: "2026-02-01T18:00:00+00:00" });
    const earlier = use({ km: 210, lastResetAt: "2026-02-01T09:00:00+00:00" });
    assert.equal(intervalStatus(iv, later).status, "due");
    assert.equal(intervalStatus(iv, earlier).status, "ok");
  });

  test("zurückdatierter Service nach der Verschiebung lässt sie erlöschen", () => {
    const chain = GRAVEL_PARTS[0];
    const iv = interval({ postponedExtraKm: 100, postponedAt: "2026-02-10T10:00:00Z" });
    const items = flattenServiceEntries([
      reset("2026-02-05", "i1", { createdAt: "2026-02-12T10:00:00Z" }),
    ]);
    const got = usageOf(
      iv,
      chain,
      [ride("2026-02-11", 210)],
      [GRAVEL, chain],
      items,
      {},
      undefined,
      "2026-02-13"
    );
    assert.equal(intervalStatus(iv, got).status, "due");
  });
});

describe("itemStatus: das schlechteste Intervall bestimmt das Teil", () => {
  const s = (...names) => names.map((status) => ({ status }));

  test("fällig vor bald vor unbekannt vor ok", () => {
    assert.equal(itemStatus(s("ok", "soon", "due", "unknown")), "due");
    assert.equal(itemStatus(s("ok", "unknown", "soon")), "soon");
    assert.equal(itemStatus(s("ok", "unknown")), "unknown");
    assert.equal(itemStatus(s("ok", "ok")), "ok");
  });

  test("ohne Intervall: ok", () => {
    assert.equal(itemStatus([]), "ok");
  });
});

describe("intervalsResetBy: Vorschlag beim Eintragen", () => {
  const tire = { id: "tire" };
  const intervals = [
    interval({ id: "check", equipmentId: "tire", task: "check_sealant" }),
    interval({ id: "refresh", equipmentId: "tire", task: "refresh_sealant" }),
    interval({ id: "own", equipmentId: "tire", task: "custom" }),
    interval({ id: "other", equipmentId: "chain", task: "check_sealant" }),
  ];

  test("gleiche Tätigkeit am selben Teil", () => {
    assert.deepEqual(intervalsResetBy("check_sealant", tire, intervals), ["check"]);
  });

  test("die größere Arbeit erledigt die kleinere mit", () => {
    assert.deepEqual(intervalsResetBy("refresh_sealant", tire, intervals), ["check", "refresh"]);
  });

  test("Austausch setzt alles am Teil zurück", () => {
    assert.deepEqual(intervalsResetBy("replace", tire, intervals), ["check", "refresh", "own"]);
  });

  test("eigene Tätigkeit: kein Vorschlag, der Text entscheidet", () => {
    assert.deepEqual(intervalsResetBy("custom", tire, intervals), []);
  });
});

describe("Kaufdatum eines Rads (Fahrplan 35 E4)", () => {
  test("Fahrten vor dem Kauf zählen nicht zum Rad", () => {
    const bought = bike("gravel", { isDefault: true, installedAt: "2026-03-01" });
    const rides = [ride("2026-02-28", 40), ride("2026-03-01", 60)];
    assert.equal(totalKm(bought, rides, [bought]), 60);
  });
});
