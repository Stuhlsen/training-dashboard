/* ============================================================
   CORE/EQUIPMENT-WEAR.JS — Verschleiß und Wartungsstatus (kein DOM)
   (Fahrplan 35 E2, Verträge V3 + V4)

   Weg der Daten: Fahrten → buildKmLedger() (wearTargets() je Fahrt, EIN
   Durchlauf für alle Teile) → totalKmOf()/intervalUsage() (Zähler) →
   intervalStatus() → itemStatus().

   Zeitregeln, damit nie eine Fahrt doppelt oder gar nicht zählt:
   - Einbau: der Einbautag zählt schon zum neuen Teil.
   - Ausbau/Ausmustern: dieser Tag zählt nicht mehr zum alten Teil.
   - Service: Fahrten am Servicetag zählen noch davor. Das Servicebuch kennt
     nur das Datum; sonst wäre die Kette direkt nach dem Eintragen wieder
     „fällig", wenn man am selben Tag lang gefahren ist.
   ============================================================ */

import { activitySport } from "./activity-sport.js";
import { routingGroupOf } from "./equipment-defaults.js";

/** @typedef {import("../types.js").Ride} Ride */
/** Ausrüstungszeile (Migration 0086) — nur die Felder, die hier zählen. Die
 *  volle Form liefert api/supabase/equipment.ts.
 *  @typedef {{id: string, kind: "bike"|"smart_bike"|"trainer"|"part"|"shoe",
 *   parentId?: string|null, partType?: string|null, isDefault?: boolean,
 *   trainerType?: "direct_drive"|"wheel_on"|null, mountedBikeId?: string|null,
 *   installedAt?: string|null, activeFrom?: string|null, retiredAt?: string|null,
 *   startKm?: number}} WearItem */
/** @typedef {{id: string, equipmentId: string, task: string, basis: "km"|"days"|"hours",
 *   value: number, postponedUntil?: string|null, postponedExtraKm?: number|null,
 *   postponedAt?: string|null}} WearInterval */
/** @typedef {{equipmentId?: string|null, task: string, resetsIntervalId?: string|null,
 *   removedTo?: "stock"|"archive"|null, installedId?: string|null}} WearServiceItem */
/** @typedef {{bikeId?: string|null, servicedOn: string, createdAt: string,
 *   voidedAt?: string|null, items: WearServiceItem[]}} WearServiceEntry */
/** @typedef {WearServiceItem & {bikeId: string|null, servicedOn: string, createdAt: string}} DatedServiceItem */
/** Zeitraum an einem Rad: `from` zählt mit, `to` nicht; null = offen.
 *  @typedef {{parentId: string, from: string|null, to: string|null}} MountPeriod */
/** @typedef {Record<string, MountPeriod[]>} MountHistory  Schlüssel: Teil-ID */
/** @typedef {Record<string, string>} Overrides  Fahrt-Schlüssel → Ausrüstungs-ID */
/** Kilometerbuch: je Ausrüstung ihre Fahrten, dazu die älteste Fahrt überhaupt.
 *  @typedef {{ridesById: Map<string, Array<{dateISO: string, km: number}>>,
 *   firstRide: string|null}} KmLedger */
/** @typedef {"due"|"soon"|"ok"|"unknown"} WearStatus */
/** @typedef {{km: number|null, days: number|null, since: string|null,
 *   lastResetAt: string|null, missingHistoryBefore: string|null}} IntervalUsage */

/** „Bald" ab 80 %, „fällig" ab 100 % (V4). */
const SOON_SHARE = 0.8;
const DUE_SHARE = 1;
const DAY_MS = 86_400_000;

/** Was am montierten Rad auf der Rolle verschleißt (V3). */
const INDOOR_GROUPS = {
  direct_drive: new Set(["drivetrain"]),
  wheel_on: new Set(["drivetrain", "cassette", "rear_wheel"]),
};

/** Tätigkeiten, bei denen die km VOR der Zählung mitzählen: dem Verschleiß
 *  ist egal, seit wann gezählt wird. Beim Schmieren sagen sie nichts aus. */
const WEAR_TASKS = new Set(["replace", "check_wear", "measure_thickness"]);

/** Kleinere Arbeiten, die eine größere mit erledigt. */
const ALSO_DONE = {
  refresh_sealant: ["check_sealant"],
  grease: ["check_play"],
  inspect: ["check_condition", "check_play", "check_torque"],
};

/** Worauf man fahren kann, draußen wie drinnen. */
const DEVICE_KINDS = ["bike", "trainer", "smart_bike"];

const rideDate = (ride) => ride.dateISO ?? ride.date;
const daysBetween = (fromISO, toISO) =>
  Math.round((Date.parse(toISO) - Date.parse(fromISO)) / DAY_MS);

/** Datum im Zeitraum? `from` inklusive, `to` exklusive. */
const isWithin = (dateISO, from, to) => (!from || dateISO >= from) && (!to || dateISO < to);

/** Ergänzt `rideKey` je Fahrt — dieselbe Regel wie `rideKeyOf()` in
 *  scripts/lib/training-store.js, damit `ride_equipment.ride_key` trifft.
 *  Braucht die VOLLSTÄNDIGE Liste in Sync-Reihenfolge (die Nummer am Tag
 *  zählt Fahrten ohne Activity-ID durch).
 *  @template {Ride} T @param {T[]} rides @returns {Array<T & {rideKey: string}>} */
export function withRideKeys(rides) {
  const perDay = new Map();
  const used = new Set();
  return rides.map((ride) => {
    if (ride.rideKey) return ride;
    let key = ride.activityId != null ? String(ride.activityId) : "";
    if (key === "") {
      const date = rideDate(ride);
      const n = (perDay.get(date) ?? 0) + 1;
      perDay.set(date, n);
      key = `${ride.dataSource || "src"}-${date}-${n}`;
    }
    let rideKey = key;
    for (let i = 2; used.has(rideKey); i++) rideKey = `${key}~${i}`;
    used.add(rideKey);
    return { ...ride, rideKey };
  });
}

/** Zeiträume eines Teils; ohne Historie gilt die Zeile selbst. */
function periodsOf(part, mountHistory) {
  if (mountHistory?.[part.id]) return mountHistory[part.id];
  return part.parentId
    ? [{ parentId: part.parentId, from: part.installedAt ?? null, to: null }]
    : [];
}

/** Teile, die am Tag `dateISO` an `parentId` verbaut waren. */
function partsMountedOn(parentId, dateISO, inventory, mountHistory) {
  return inventory.filter(
    (item) =>
      item.kind === "part" &&
      isWithin(dateISO, null, item.retiredAt) &&
      periodsOf(item, mountHistory).some(
        (p) => p.parentId === parentId && isWithin(dateISO, p.from, p.to)
      )
  );
}

/** Von Hand zugeordnete Ausrüstung, sofern sie noch existiert und zur Sportart passt. */
function overrideFor(ride, inventory, overrides, kinds) {
  const id = overrides?.[ride.rideKey ?? String(ride.activityId ?? "")];
  return id ? inventory.find((item) => item.id === id && kinds.includes(item.kind)) : undefined;
}

function shoeFor(ride, inventory, overrides) {
  const override = overrideFor(ride, inventory, overrides, ["shoe"]);
  if (override) return override;
  const date = rideDate(ride);
  return inventory
    .filter(
      (item) =>
        item.kind === "shoe" && item.activeFrom && isWithin(date, item.activeFrom, item.retiredAt)
    )
    .reduce(
      (latest, item) => (!latest || item.activeFrom > latest.activeFrom ? item : latest),
      undefined
    );
}

function deviceFor(ride, inventory, overrides) {
  const override = overrideFor(ride, inventory, overrides, DEVICE_KINDS);
  if (override) return override;
  const kinds = ride.indoor === true ? ["trainer", "smart_bike"] : ["bike"];
  return inventory.find(
    (item) =>
      item.isDefault &&
      kinds.includes(item.kind) &&
      isWithin(rideDate(ride), item.installedAt, item.retiredAt)
  );
}

/** Rad, Rolle oder Schuh dieser Fahrt: von Hand zugeordnet, sonst der
 *  Standard. undefined = zählt nirgends. Mit leeren `overrides` = Standard.
 *  Fahrten ohne Activity-ID brauchen vorher `withRideKeys()`.
 *  @template {WearItem} T
 *  @param {Ride} ride @param {T[]} inventory @param {Overrides} overrides
 *  @returns {T|undefined} */
export function equipmentFor(ride, inventory, overrides) {
  const sport = activitySport(ride);
  if (sport === "run") return shoeFor(ride, inventory, overrides);
  return sport === "ride" ? deviceFor(ride, inventory, overrides) : undefined;
}

/** Was sich dieser Fahrt von Hand zuordnen lässt (E6): Räder und Rollen bzw.
 *  bei Läufen Schuhe, soweit es sie an dem Tag schon und noch gab. Ob drinnen
 *  oder draußen, schränkt nicht ein: das Feld fehlt an alten Fahrten.
 *  @template {WearItem} T
 *  @param {Ride} ride @param {T[]} inventory @returns {T[]} */
export function assignableEquipment(ride, inventory) {
  const sport = activitySport(ride);
  const kinds = sport === "run" ? ["shoe"] : sport === "ride" ? DEVICE_KINDS : [];
  return inventory.filter(
    (item) =>
      kinds.includes(item.kind) &&
      isWithin(
        rideDate(ride),
        item.kind === "shoe" ? item.activeFrom : item.installedAt,
        item.retiredAt
      )
  );
}

/** Wer bekommt die km dieser Fahrt? (V3) Liefert das Gerät bzw. den Schuh
 *  selbst plus die verschleißenden Teile. Ein Rad auf der Rolle zählt nur
 *  über seine Teile mit, nicht selbst: gefahren ist es ja nicht.
 *  Fahrten ohne Activity-ID brauchen vorher `withRideKeys()`.
 *  @param {Ride} ride @param {WearItem[]} inventory @param {Overrides} overrides
 *  @param {MountHistory} [mountHistory] @returns {string[]} */
export function wearTargets(ride, inventory, overrides, mountHistory) {
  const device = equipmentFor(ride, inventory, overrides);
  if (!device) return [];
  if (device.kind === "shoe") return [device.id];
  const mountedOn = (parentId) => partsMountedOn(parentId, rideDate(ride), inventory, mountHistory);
  // Typ nicht angegeben: Direktantrieb, denn der Antrieb verschleißt immer.
  const groups =
    device.kind === "trainer" ? INDOOR_GROUPS[device.trainerType ?? "direct_drive"] : undefined;
  const bikeParts =
    groups && device.mountedBikeId
      ? mountedOn(device.mountedBikeId).filter((part) => groups.has(routingGroupOf(part.partType)))
      : [];
  return [device, ...mountedOn(device.id), ...bikeParts].map((item) => item.id);
}

/** Ordnet alle Fahrten einmal zu; die Zähler lesen danach nur noch ab.
 *  null, wenn die Fahrten nicht geladen sind.
 *  @param {Ride[]|null} rides  alle Sportarten, vollständig (s. withRideKeys)
 *  @param {WearItem[]} inventory @param {Overrides} overrides
 *  @param {MountHistory} [mountHistory] @returns {KmLedger|null} */
export function buildKmLedger(rides, inventory, overrides, mountHistory) {
  if (rides === null) return null;
  const ridesById = new Map(inventory.map((item) => [item.id, []]));
  let firstRide = null;
  for (const ride of withRideKeys(rides)) {
    const dateISO = rideDate(ride);
    if (!firstRide || dateISO < firstRide) firstRide = dateISO;
    if (!(ride.km > 0)) continue;
    for (const id of wearTargets(ride, inventory, overrides, mountHistory)) {
      ridesById.get(id).push({ dateISO, km: ride.km });
    }
  }
  return { ridesById, firstRide };
}

/** Summe der km ab dem Tag NACH `afterISO` (null = alles). */
function sumKm(item, ledger, afterISO) {
  return (ledger.ridesById.get(item.id) ?? [])
    .filter((ride) => !afterISO || ride.dateISO > afterISO)
    .reduce((sum, ride) => sum + ride.km, 0);
}

/** Gesamt-km eines Teils inkl. Start-km — dieser Zähler wird nie
 *  zurückgesetzt. null, wenn die Fahrten nicht geladen sind.
 *  @param {WearItem} item @param {KmLedger|null} ledger @returns {number|null} */
export function totalKmOf(item, ledger) {
  return ledger && (item.startKm ?? 0) + sumKm(item, ledger, null);
}

/** Aufgezeichnete km nach diesem Tag (null = alle), ohne Start-km. null,
 *  wenn die Fahrten nicht geladen sind.
 *  @param {WearItem} item @param {KmLedger|null} ledger @param {string|null} afterISO
 *  @returns {number|null} */
export function kmSince(item, ledger, afterISO) {
  return ledger && sumKm(item, ledger, afterISO);
}

/** Servicebuch → datierte Positionen, ohne stornierte Vorgänge.
 *  @param {WearServiceEntry[]} entries @returns {DatedServiceItem[]} */
export function flattenServiceEntries(entries) {
  return entries
    .filter((entry) => !entry.voidedAt)
    .flatMap(({ bikeId, servicedOn, createdAt, items }) =>
      items.map((item) => ({ ...item, bikeId: bikeId ?? null, servicedOn, createdAt }))
    );
}

const byServiceDate = (a, b) =>
  a.servicedOn.localeCompare(b.servicedOn) || Date.parse(a.createdAt) - Date.parse(b.createdAt);

/** Zeiträume EINES Teils aus seinen Tausch-Positionen.
 *  Der letzte, offene Zeitraum folgt immer der Zeile (`parentId`): wurde ein
 *  Teil ohne Eintrag umgehängt, gilt das neue Rad ab `installedAt`. */
function mountPeriodsOf(part, swaps) {
  const isInstall = (swap) => swap.installedId === part.id;
  const closed = [];
  let open = null;
  let lastDate = part.installedAt ?? null;

  // Aus- und Einbau in einem Vorgang haben dieselbe Zeit: Ausbau zuerst.
  const ordered = [...swaps].sort((a, b) => byServiceDate(a, b) || isInstall(a) - isInstall(b));
  for (const swap of ordered) {
    // Ausbau ohne bekannten Einbau: es hing dort seit dem letzten bekannten Datum.
    if (!isInstall(swap) && !open) open = { parentId: swap.bikeId, from: lastDate };
    if (open) closed.push({ ...open, to: swap.servicedOn });
    open = isInstall(swap) ? { parentId: swap.bikeId, from: swap.servicedOn } : null;
    if (!lastDate || swap.servicedOn > lastDate) lastDate = swap.servicedOn;
  }

  if (part.parentId && open?.parentId === part.parentId) {
    closed.push({ ...open, to: null });
  } else if (part.parentId) {
    if (open) closed.push({ ...open, to: lastDate });
    closed.push({ parentId: part.parentId, from: lastDate, to: null });
  }
  // bikeId null = Rad gelöscht; dazu kann keine Fahrt mehr passen.
  return closed.filter((period) => period.parentId);
}

/** Einbau-Historie aller Teile aus den Tausch-Positionen (V3). Voraussetzung:
 *  `installedAt` bleibt der ERSTE Einbau, auch wenn ein Teil aus dem Lager
 *  zurückkommt — die Wechsel danach stehen im Servicebuch.
 *  @param {WearItem[]} inventory @param {DatedServiceItem[]} serviceItems
 *  @returns {MountHistory} */
export function buildMountHistory(inventory, serviceItems) {
  // Ohne Ausbau-Ziel und ohne neues Teil wurde an Ort und Stelle erneuert.
  const swaps = serviceItems.filter(
    (item) => item.task === "replace" && (item.removedTo || item.installedId)
  );
  return Object.fromEntries(
    inventory
      .filter((item) => item.kind === "part")
      .map((part) => [
        part.id,
        mountPeriodsOf(
          part,
          swaps.filter((swap) => swap.equipmentId === part.id || swap.installedId === part.id)
        ),
      ])
  );
}

/** Stand eines Intervalls seit Zählstart: letzter Service mit diesem
 *  Intervall, sonst Einbau (`installedAt`) bzw. erster Lauf (`activeFrom`).
 *  `missingHistoryBefore` = Datum der ältesten Fahrt, wenn der Zählstart
 *  davor liegt (die km davor fehlen).
 *  @param {WearInterval} interval @param {WearItem} item @param {KmLedger|null} ledger
 *  @param {DatedServiceItem[]} serviceItems @param {string} todayISO
 *  @returns {IntervalUsage} */
export function intervalUsage(interval, item, ledger, serviceItems, todayISO) {
  const resets = serviceItems.filter((s) => s.resetsIntervalId === interval.id).sort(byServiceDate);
  const lastService = resets.at(-1)?.servicedOn ?? null;
  // Schuhe: installedAt ist nur der Tag des Eintragens (V1).
  const start = item.kind === "shoe" ? item.activeFrom : item.installedAt;
  const since = lastService ?? start ?? null;
  const lastResetAt = resets.reduce(
    (latest, s) => (!latest || Date.parse(s.createdAt) > Date.parse(latest) ? s.createdAt : latest),
    null
  );
  const days = since ? daysBetween(since, todayISO) : null;
  if (!ledger) return { km: null, days, since, lastResetAt, missingHistoryBefore: null };

  const startKm = !lastService && WEAR_TASKS.has(interval.task) ? (item.startKm ?? 0) : 0;
  const km = startKm + sumKm(item, ledger, lastService);
  const { firstRide } = ledger;
  const missingHistoryBefore = firstRide && (!since || since < firstRide) ? firstRide : null;
  return { km, days, since, lastResetAt, missingHistoryBefore };
}

/** Gilt die Verschiebung noch? Sie erlischt mit dem nächsten EINGETRAGENEN
 *  Service, auch wenn er zurückdatiert ist.
 *  @param {WearInterval} interval @param {IntervalUsage} usage @returns {boolean} */
export function isPostponed(interval, usage) {
  if (!interval.postponedAt) return false;
  return !usage.lastResetAt || Date.parse(usage.lastResetAt) <= Date.parse(interval.postponedAt);
}

/** Intervall-Länge samt Verschiebung; ein früheres Datum verkürzt nie.
 *  @param {WearInterval} interval @param {IntervalUsage} usage @returns {number} */
export function intervalDueValue(interval, usage) {
  if (!isPostponed(interval, usage)) return interval.value;
  if (interval.basis === "km") return interval.value + (interval.postponedExtraKm ?? 0);
  if (!interval.postponedUntil) return interval.value;
  return Math.max(interval.value, daysBetween(usage.since, interval.postponedUntil));
}

/** Fällig ab 100 %, bald ab 80 %. „unknown", wenn die Fahrten fehlen (dann
 *  auch bei Tagen — die Seite zeigt einheitlich „—"), der Zählstart bei
 *  Tagen unbekannt ist oder die Basis Fahrstunden ist (noch ohne Berechnung).
 *  @param {WearInterval} interval @param {IntervalUsage} usage
 *  @returns {{status: WearStatus, share: number, remaining: {km?: number, days?: number}}} */
export function intervalStatus(interval, usage) {
  const used = usage.km === null ? null : usage[interval.basis];
  if (used === null || used === undefined) return { status: "unknown", share: 0, remaining: {} };

  const value = intervalDueValue(interval, usage);
  const share = used / value;
  const status = share >= DUE_SHARE ? "due" : share >= SOON_SHARE ? "soon" : "ok";
  return { status, share, remaining: { [interval.basis]: value - used } };
}

/** Status eines Teils = sein schlechtestes Intervall; ohne Intervall „ok".
 *  @param {Array<{status: WearStatus}>} intervalStatuses @returns {WearStatus} */
export function itemStatus(intervalStatuses) {
  const found = new Set(intervalStatuses.map((s) => s.status));
  return ["due", "soon", "unknown"].find((status) => found.has(status)) ?? "ok";
}

/** Welche Intervalle erledigt diese Tätigkeit am Teil? Nur ein Vorschlag für
 *  die Maske. Austausch erledigt alles; bei eigenen Tätigkeiten entscheidet
 *  der Freitext, darum kein Vorschlag.
 *  @param {string} task @param {{id: string}} item
 *  @param {WearInterval[]} intervals @returns {string[]} */
export function intervalsResetBy(task, item, intervals) {
  if (task === "custom") return [];
  const done = new Set([task, ...(ALSO_DONE[task] ?? [])]);
  return intervals
    .filter(
      (interval) =>
        interval.equipmentId === item.id && (task === "replace" || done.has(interval.task))
    )
    .map((interval) => interval.id);
}
