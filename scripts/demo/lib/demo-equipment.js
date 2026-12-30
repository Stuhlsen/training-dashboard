/* ============================================================
   DEMO/LIB/DEMO-EQUIPMENT.JS — Demo-Ausrüstung (Fahrplan 35 E1)
   Baut die Zeilen für equipment + Intervalle + Servicebuch eines
   Demo-Athleten und die Einträge der gemeinsamen Teile-Liste.
   Reiner Rechen-Code: kein I/O. Alles frei erfunden.

   Lena:  Gravelbike (Standard), Rolle, Teile mit Intervallen, zwei
          Servicebuch-Vorgänge. Die Reifen stehen in der Teile-Liste,
          der Sattel nicht — er ist ein Platzhalter (V1b).
   Jonas: Zeitfahrrad (Standard) + ein Laufschuh.
   ============================================================ */

import { randomUUID } from "node:crypto";

const TIRE_FRONT_ID = "d3a0c0de-0000-4000-8000-000000000351";
const TIRE_REAR_ID = "d3a0c0de-0000-4000-8000-000000000352";

/** Feste IDs, damit der ergänzende Seed die Einträge wiederfindet. */
export const DEMO_CATALOG = [
  {
    id: TIRE_FRONT_ID,
    part_type: "tire_front",
    brand: "Demo Reifen",
    model: "Schotter",
    variant: "40-622",
    specs: { width_mm: 40 },
  },
  {
    id: TIRE_REAR_ID,
    part_type: "tire_rear",
    brand: "Demo Reifen",
    model: "Schotter",
    variant: "40-622",
    specs: { width_mm: 40 },
  },
];

/** Jede Zeile trägt alle Spalten: PostgREST verlangt gleiche Schlüssel je Insert. */
const EMPTY_ITEM = {
  parent_id: null,
  brand: null,
  model: null,
  variant: null,
  catalog_id: null,
  bike_type: null,
  crank_length_mm: null,
  chain_care: null,
  tire_setup: null,
  shifting: null,
  is_default: false,
  trainer_type: null,
  mounted_bike_id: null,
  part_type: null,
  installed_at: null,
  shoe_category: null,
  active_from: null,
  retired_at: null,
};

/** @param {string} today YYYY-MM-DD @param {number} days */
function daysBefore(today, days) {
  const [y, m, d] = today.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
}

const item = (row) => ({ ...EMPTY_ITEM, id: randomUUID(), ...row });
const interval = (equipment, task, basis, value) => ({
  id: randomUUID(),
  equipment_id: equipment.id,
  task,
  basis,
  value,
});

function lenaEquipment(today) {
  const ago = (days) => daysBefore(today, days);
  const bike = item({
    kind: "bike",
    name: "Gravelbike",
    bike_type: "gravel",
    crank_length_mm: 170,
    chain_care: "oil",
    tire_setup: "tubeless",
    shifting: "mechanical",
    is_default: true,
  });
  const trainer = item({
    kind: "trainer",
    name: "Kickr Core 2",
    brand: "Wahoo",
    model: "Kickr Core 2",
    trainer_type: "direct_drive",
    mounted_bike_id: bike.id,
    is_default: true,
  });
  const part = (part_type, name, installedDaysAgo, extra = {}) =>
    item({
      kind: "part",
      part_type,
      name,
      parent_id: bike.id,
      installed_at: ago(installedDaysAgo),
      ...extra,
    });
  const demoTire = { brand: "Demo Reifen", model: "Schotter", variant: "40-622" };

  const chain = part("chain", "Kette", 120);
  const cassette = part("cassette", "Kassette", 300);
  const padsFront = part("brake_pads_front", "Bremsbeläge vorn", 200);
  const sealant = part("sealant", "Dichtmilch", 40);
  const tireFront = part("tire_front", "Reifen vorn", 40, {
    ...demoTire,
    catalog_id: TIRE_FRONT_ID,
  });
  const tireRear = part("tire_rear", "Reifen hinten", 40, {
    ...demoTire,
    catalog_id: TIRE_REAR_ID,
  });
  const oldTireRear = part("tire_rear", "Reifen hinten (alt)", 300, {
    parent_id: null,
    retired_at: ago(40),
  });
  const saddle = part("saddle", "Sattel", 60, { brand: "Demo Sattel", model: "Eigenbau 145" });

  const lubricate = interval(chain, "lubricate", "km", 200);
  const refreshSealant = interval(sealant, "refresh_sealant", "days", 120);
  const care = { id: randomUUID(), bike_id: bike.id, serviced_on: ago(14), entry_kind: "care" };
  const swap = { id: randomUUID(), bike_id: bike.id, serviced_on: ago(40), entry_kind: "swap" };

  return {
    equipment: [
      bike,
      trainer,
      chain,
      cassette,
      padsFront,
      sealant,
      tireFront,
      tireRear,
      oldTireRear,
      saddle,
    ],
    equipment_intervals: [
      lubricate,
      interval(chain, "check_wear", "km", 500),
      interval(cassette, "replace", "km", 8000),
      interval(padsFront, "measure_thickness", "km", 1000),
      refreshSealant,
      interval(tireRear, "check_condition", "km", 1000),
      interval(saddle, "check_torque", "days", 180),
    ],
    equipment_service_log: [
      { ...care, cost_cents: null, note: "Kette geputzt und geölt" },
      { ...swap, cost_cents: 4490, note: "Neuer Reifen hinten" },
    ],
    equipment_service_items: [
      {
        log_id: care.id,
        equipment_id: chain.id,
        task: "lubricate",
        resets_interval_id: lubricate.id,
        removed_to: null,
        installed_id: null,
      },
      {
        log_id: swap.id,
        equipment_id: oldTireRear.id,
        task: "replace",
        resets_interval_id: null,
        removed_to: "archive",
        installed_id: tireRear.id,
      },
      {
        log_id: swap.id,
        equipment_id: sealant.id,
        task: "refresh_sealant",
        resets_interval_id: refreshSealant.id,
        removed_to: null,
        installed_id: null,
      },
    ],
  };
}

function jonasEquipment(today) {
  const bike = item({ kind: "bike", name: "Zeitfahrrad", bike_type: "tt", is_default: true });
  const shoe = item({
    kind: "shoe",
    name: "Laufschuh Alltag",
    shoe_category: "alltag",
    installed_at: daysBefore(today, 90),
    active_from: daysBefore(today, 90),
  });
  return {
    equipment: [bike, shoe],
    equipment_intervals: [interval(shoe, "replace", "km", 700)],
    equipment_service_log: [],
    equipment_service_items: [],
  };
}

const BUILDERS = { demo1: lenaEquipment, demo2: jonasEquipment };

/**
 * Zeilen je Tabelle, in Einfüge-Reihenfolge, noch ohne profile_id.
 * @param {string} athleteId
 * @param {string} today YYYY-MM-DD
 * @returns {Record<string, object[]>|null} null = Athlet ohne Demo-Ausrüstung
 */
export function buildDemoEquipment(athleteId, today) {
  return BUILDERS[athleteId]?.(today) ?? null;
}
