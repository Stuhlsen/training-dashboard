/* Deutsche Bezeichnungen je Schlüssel (Fahrplan 35 V2 + V2b). Einzige Stelle:
   Teile-Liste, Wartungsplan und Servicebuch lesen alle diese Tabellen. */

import type { BikeType } from "../../api/supabase/equipment";

export const TASK_LABELS: Record<string, string> = {
  lubricate: "Schmieren",
  clean: "Reinigen",
  check_wear: "Verschleiß messen",
  measure_thickness: "Dicke messen",
  check_condition: "Zustand prüfen",
  check_pressure: "Luftdruck prüfen",
  check_sealant: "Dichtmilch prüfen",
  refresh_sealant: "Dichtmilch erneuern",
  check_play: "Spiel prüfen",
  check_torque: "Drehmoment prüfen",
  grease: "Fetten",
  bleed: "Entlüften",
  true_wheel: "Laufrad zentrieren",
  inspect: "Durchsehen",
  replace: "Tauschen",
  custom: "Eigene Tätigkeit",
};

export const PART_LABELS: Record<string, string> = {
  chain: "Kette",
  chainrings: "Kettenblätter",
  bottom_bracket: "Tretlager",
  crank: "Kurbel",
  pedals: "Pedale",
  derailleurs: "Schaltwerk & Umwerfer",
  cables: "Schaltzüge & Hüllen",
  cassette: "Kassette",
  freehub: "Freilauf",
  tire_rear: "Reifen hinten",
  wheel_bearings_rear: "Radlager hinten",
  tire_front: "Reifen vorn",
  wheel_bearings_front: "Radlager vorn",
  sealant: "Dichtmilch & Ventile",
  brake_pads_front: "Bremsbeläge vorn",
  brake_pads_rear: "Bremsbeläge hinten",
  brake_rotor_front: "Bremsscheibe vorn",
  brake_rotor_rear: "Bremsscheibe hinten",
  brake_hydraulics: "Bremshydraulik",
  axles: "Steckachsen",
  headset: "Steuersatz",
  bolts_cockpit: "Schrauben am Cockpit",
  seatpost: "Sattelstütze",
  saddle: "Sattel",
  bar_tape: "Lenkerband",
  hoods: "Griffgummis",
  small_parts: "Kleinteile & Rahmenschutz",
  cog: "Kassette der Rolle",
  custom: "Eigenes Teil",
};

export const BIKE_TYPE_LABELS: Record<BikeType, string> = {
  road: "Rennrad",
  gravel: "Gravel",
  tt: "Zeitfahrrad (TT)",
  mtb: "Mountainbike (MTB)",
};
