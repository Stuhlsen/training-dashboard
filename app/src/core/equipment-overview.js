/* ============================================================
   CORE/EQUIPMENT-OVERVIEW.JS — Übersicht für den Ausrüstungs-Tab
   (Fahrplan 35 E4, kein DOM)

   Setzt die Bausteine aus equipment-wear.js in der festgelegten Reihenfolge
   (V4) zusammen, damit Tab und Status-Punkt in der Navigation dieselben
   Zahlen zeigen. Dazu Start-km beim Anlegen und das Verschieben.
   ============================================================ */

import { PART_TYPES } from "./equipment-defaults.js";
import {
  buildKmLedger,
  buildMountHistory,
  flattenServiceEntries,
  intervalDueValue,
  intervalStatus,
  intervalUsage,
  isPostponed,
  itemStatus,
  kmSince,
  totalKmOf,
} from "./equipment-wear.js";
import { addDaysISO } from "./format.js";

/** @typedef {import("./equipment-wear.js").WearItem} WearItem */
/** @typedef {import("./equipment-wear.js").WearInterval} WearInterval */
/** @typedef {import("./equipment-wear.js").WearServiceEntry} WearServiceEntry */
/** @typedef {import("./equipment-wear.js").IntervalUsage} IntervalUsage */
/** @typedef {import("./equipment-wear.js").WearStatus} WearStatus */
/** @typedef {import("../types.js").Ride} Ride */
/** @template {WearInterval} V
 *  @typedef {{interval: V, usage: IntervalUsage, postponed: boolean,
 *   result: ReturnType<typeof intervalStatus>}} IntervalView */
/** @template {WearItem} T @template {WearInterval} V
 *  @typedef {{item: T, status: WearStatus, totalKm: number|null,
 *   lastService: {date: string, km: number|null}|null,
 *   intervals: Array<IntervalView<V>>}} ItemView */

const DEVICE_KINDS = new Set(["bike", "trainer", "smart_bike"]);
const URGENCY = { due: 0, soon: 1, unknown: 2, ok: 2 };

const byUrgency = (a, b) =>
  URGENCY[a.status] - URGENCY[b.status] ||
  PART_TYPES.indexOf(a.item.partType) - PART_TYPES.indexOf(b.item.partType);

/** Alles, was der Tab zeigt. Lagerteile und Ausgemustertes zählen nicht mit.
 *  @template {WearItem} T @template {WearInterval} V
 *  @param {{equipment: T[], intervals: V[], entries: WearServiceEntry[],
 *   rides: Ride[]|null, overrides?: Record<string, string>, todayISO: string}} input */
export function evaluateEquipment({ equipment, intervals, entries, rides, overrides = {}, todayISO }) {
  const serviceItems = flattenServiceEntries(entries);
  const history = buildMountHistory(equipment, serviceItems);
  const ledger = buildKmLedger(rides, equipment, overrides, history);

  /** @param {T} item @returns {ItemView<T, V>} */
  const evaluateItem = (item) => {
    const own = intervals
      .filter((interval) => interval.equipmentId === item.id)
      .map((interval) => {
        const usage = intervalUsage(interval, item, ledger, serviceItems, todayISO);
        const result = intervalStatus(interval, usage);
        return { interval, usage, result, postponed: isPostponed(interval, usage) };
      });
    const lastDate = serviceItems
      // Ausgebaut werden ist kein Service am Teil.
      .filter((service) => service.equipmentId === item.id && !service.removedTo)
      .reduce((latest, { servicedOn }) => (servicedOn > latest ? servicedOn : latest), "");
    return {
      item,
      status: itemStatus(own.map(({ result }) => result)),
      totalKm: totalKmOf(item, ledger),
      lastService: lastDate ? { date: lastDate, km: kmSince(item, ledger, lastDate) } : null,
      intervals: own,
    };
  };

  const active = equipment.filter((item) => !item.retiredAt || item.retiredAt > todayISO);
  const parts = active.filter((item) => item.kind === "part");
  const devices = active
    .filter((item) => DEVICE_KINDS.has(item.kind))
    .map((item) => {
      const mounted = parts
        .filter((part) => part.parentId === item.id)
        .map(evaluateItem)
        .sort(byUrgency);
      return { ...evaluateItem(item), status: itemStatus(mounted), parts: mounted };
    });
  const shoes = active.filter((item) => item.kind === "shoe").map(evaluateItem);
  const counted = [...devices.flatMap((device) => device.parts), ...shoes];
  const count = (status) => counted.filter((view) => view.status === status).length;
  return {
    devices,
    shoes,
    stock: parts.filter((part) => !part.parentId).map(evaluateItem),
    dueCount: count("due"),
    soonCount: count("soon"),
  };
}

/** Wie viele km hat das Dashboard für dieses (neue oder geänderte) Gerät
 *  schon selbst gezählt? null, wenn die Fahrten nicht geladen sind.
 *  @param {WearItem} candidate @param {WearItem[]} equipment @param {Ride[]|null} rides
 *  @param {Record<string, string>} overrides  von Hand zugeordnete Fahrten
 *  @returns {number|null} */
export function recordedKmOn(candidate, equipment, rides, overrides) {
  const others = equipment.filter((item) => item.id !== candidate.id);
  return kmSince(candidate, buildKmLedger(rides, [candidate, ...others], overrides), null);
}

/** Liest den km-Stand eines Geräts am Ende eines Tages ab, gerundet; null,
 *  wenn die Fahrten nicht geladen sind. Ordnet die Fahrten nur einmal zu.
 *  @param {WearItem} device @param {WearItem[]} equipment @param {Ride[]|null} rides
 *  @param {Record<string, string>} overrides  von Hand zugeordnete Fahrten
 *  @returns {(dateISO: string) => number|null} */
export function odometerReader(device, equipment, rides, overrides) {
  const ledger = buildKmLedger(rides, equipment, overrides);
  return (dateISO) =>
    ledger && Math.round(totalKmOf(device, ledger) - kmSince(device, ledger, dateISO));
}

/** km-Stand vom Tacho → Start-km: nur der Teil, den das Dashboard nicht
 *  selbst gezählt hat, sonst wären diese km doppelt.
 *  @param {number|null} odometerKm @param {number} recordedKm @returns {number} */
export function startKmFromOdometer(odometerKm, recordedKm) {
  return odometerKm === null ? 0 : Math.max(0, Math.round(odometerKm - recordedKm));
}

/** Verschiebt ein Intervall (G3: einmal bis zum nächsten Service). Gerechnet
 *  wird ab der Fälligkeit oder, wenn die schon vorbei ist, ab heute.
 *  null = verschiebt nichts (Startwert fehlt, Datum vor der Fälligkeit).
 *  @param {WearInterval} interval @param {IntervalUsage} usage
 *  @param {{addKm?: number, addDays?: number, until?: string}} by
 *  @param {string} todayISO @param {string} nowISO */
export function postponePatch(interval, usage, by, todayISO, nowISO) {
  const dueValue = intervalDueValue(interval, usage);
  if (interval.basis === "km") {
    if (usage.km === null || !(by.addKm > 0)) return null;
    const extra = Math.max(dueValue, usage.km) + by.addKm - interval.value;
    return { postponedAt: nowISO, postponedExtraKm: Math.round(extra), postponedUntil: null };
  }
  if (!usage.since) return null;
  const dueOn = addDaysISO(usage.since, dueValue);
  const from = dueOn > todayISO ? dueOn : todayISO;
  const until = by.addDays > 0 ? addDaysISO(from, by.addDays) : by.until;
  if (!until || until <= from) return null;
  return { postponedAt: nowISO, postponedExtraKm: null, postponedUntil: until };
}
