/* ============================================================
   CORE/EQUIPMENT-DEFAULTS.JS — Teile, Tätigkeiten, Richtwerte
   (Fahrplan 35 E2, Verträge V2 + V2b)

   Richtwerte sind Orientierung, keine Wahrheit: jeder Wert ist je Teil
   änderbar, und bei der Kette schlägt die Verschleißlehre die km. Darum
   hat die Kette bewusst KEIN Austausch-Intervall, nur eins zum Messen.

   QUELLEN (geöffnet 2026-12-29). Ohne Kürzel = eigene Setzung.
   [CUBE]     Cube Bedienungsanleitung BIKE 2026 (DE), Kap. 12: Kette
              reinigen/schmieren „spätestens alle 200 km"; Inspektion alle
              2000 km / 1x pro Jahr, bei intensiver Nutzung alle 500 km /
              2 Monate. Kap. 8.8: Achsgewinde leicht fetten.
              Welche Teile dabei zu prüfen sind, legt die Tabelle nicht
              einzeln fest — die Zuordnung je Teil ist unsere.
   [SILCA]    Silca Drivetrain Care (PDF 2025-08): Nachschmieren
              Tropfwachs 160–240 km, Heißwachs 480–640 km.
   [SCHWALBE] Schwalbe FAQ: Doc Blue aktiv ca. 2000 km bzw. 2–7 Monate;
              Laufleistung Standardreifen 2000–5000 km.
   [SRAM]     SRAM Brake Service Guide: DOT-Bremsen mindestens 1x pro Jahr
              entlüften, Mineralöl alle zwei Jahre.
   [ASICS]    asics.com/de: Laufschuhe alle 650–800 km wechseln.
   [BROOKS]   brooksrunning.com/de: 500–800 km.
   ============================================================ */

/** @typedef {"drivetrain"|"cassette"|"rear_wheel"|"rest"} RoutingGroup */
/** @typedef {{task: string, basis: "km"|"days", value: number, source: "default"}} DefaultInterval */
/** @typedef {{kind?: string, chainCare?: "wax"|"oil"|null, tireSetup?: "tubeless"|"tube"|null,
 *   shifting?: "mechanical"|"electronic"|null}} EquipmentSetup */

/** Tätigkeiten (V2b). Den deutschen Text je Schlüssel hält die Oberfläche. */
export const TASKS = [
  "lubricate",
  "clean",
  "check_wear",
  "measure_thickness",
  "check_condition",
  "check_pressure",
  "check_sealant",
  "refresh_sealant",
  "check_play",
  "check_torque",
  "grease",
  "bleed",
  "true_wheel",
  "inspect",
  "replace",
  "custom",
];

const YEAR = 365;
/** Prüfabstand für Teile, die sich schnell abnutzen ([CUBE], intensive Nutzung). */
const WEAR_CHECK_KM = 500;
/** Prüfabstand für langsam verschleißende Teile ([CUBE], normale Nutzung). */
const INSPECTION_KM = 2000;

const km = (task, value) => ({ task, basis: "km", value });
const days = (task, value) => ({ task, basis: "days", value });

/**
 * Eine Zeile je Teil:
 *   group        Routing-Gruppe (V3, wer bekommt bei welcher Fahrt km)
 *   tasks        sinnvolle Tätigkeiten; „replace"/„custom" kommen überall dazu
 *   intervals    Richtwerte (oder Funktion des Rad-Setups)
 *   preselected  im Rad-Assistenten vorausgewählt
 *   onBike       false = gibt es nicht am normalen Rad
 *   fits         nur bei passendem Setup vorhanden
 */
const PARTS = {
  chain: {
    group: "drivetrain",
    tasks: ["lubricate", "clean", "check_wear"],
    // Wachs: oberer Wert für Tropfwachs [SILCA]. Heißwachs hält länger —
    // danach fragt das Setup nicht, darum die sichere Seite.
    intervals: (setup) => [
      km("lubricate", setup.chainCare === "wax" ? 240 : 200), // Öl: [CUBE]
      km("check_wear", WEAR_CHECK_KM), // [CUBE]
    ],
    preselected: true,
  },
  chainrings: {
    group: "drivetrain",
    tasks: ["check_wear", "clean", "check_torque"],
    intervals: [km("check_wear", INSPECTION_KM)], // [CUBE]
    preselected: true,
  },
  bottom_bracket: {
    group: "drivetrain",
    tasks: ["check_play", "grease"],
    intervals: [days("check_play", YEAR)], // [CUBE]
  },
  crank: {
    group: "drivetrain",
    tasks: ["check_torque", "grease", "check_play"],
    intervals: [days("check_torque", YEAR)], // [CUBE]
  },
  pedals: {
    group: "drivetrain",
    tasks: ["grease", "check_play", "check_torque"],
    intervals: [days("grease", YEAR)],
  },
  derailleurs: {
    group: "drivetrain",
    tasks: ["clean", "lubricate", "check_wear", "check_condition"],
    intervals: [km("clean", INSPECTION_KM)],
  },
  cables: {
    group: "drivetrain",
    tasks: ["check_condition", "lubricate"],
    intervals: [km("check_condition", INSPECTION_KM)], // [CUBE]
    preselected: true,
    fits: (setup) => setup.shifting !== "electronic",
  },
  cassette: {
    group: "cassette",
    tasks: ["check_wear", "clean"],
    intervals: [km("check_wear", INSPECTION_KM)], // [CUBE]
    preselected: true,
  },
  freehub: {
    group: "rear_wheel",
    tasks: ["grease", "clean", "check_play"],
    intervals: [days("grease", YEAR)],
  },
  tire_rear: {
    group: "rear_wheel",
    tasks: ["check_wear", "check_condition", "check_pressure"],
    // [SCHWALBE] 2000–5000 km; hinten der kleinere Wert, weil dort mehr
    // Gewicht und der Antrieb wirken (Lage in der Spanne: eigene Setzung).
    intervals: [km("replace", 3000)],
    preselected: true,
  },
  wheel_bearings_rear: {
    group: "rear_wheel",
    tasks: ["check_play", "grease", "true_wheel"],
    intervals: [days("check_play", YEAR)], // [CUBE]
  },
  tire_front: {
    group: "rest",
    tasks: ["check_wear", "check_condition", "check_pressure"],
    intervals: [km("replace", 5000)], // [SCHWALBE], oberer Wert
    preselected: true,
  },
  wheel_bearings_front: {
    group: "rest",
    tasks: ["check_play", "grease", "true_wheel"],
    intervals: [days("check_play", YEAR)], // [CUBE]
  },
  sealant: {
    group: "rest",
    tasks: ["check_sealant", "refresh_sealant"],
    intervals: [days("check_sealant", 60), days("refresh_sealant", 210)], // [SCHWALBE] 2 bzw. 7 Monate
    preselected: true,
    fits: (setup) => setup.tireSetup !== "tube",
  },
  brake_pads_front: {
    group: "rest",
    tasks: ["measure_thickness", "clean"],
    intervals: [km("measure_thickness", WEAR_CHECK_KM)], // [CUBE]
    preselected: true,
  },
  brake_pads_rear: {
    group: "rest",
    tasks: ["measure_thickness", "clean"],
    intervals: [km("measure_thickness", WEAR_CHECK_KM)], // [CUBE]
    preselected: true,
  },
  brake_rotor_front: {
    group: "rest",
    tasks: ["measure_thickness", "clean", "check_torque"],
    intervals: [km("measure_thickness", INSPECTION_KM)], // [CUBE]
    preselected: true,
  },
  brake_rotor_rear: {
    group: "rest",
    tasks: ["measure_thickness", "clean", "check_torque"],
    intervals: [km("measure_thickness", INSPECTION_KM)], // [CUBE]
    preselected: true,
  },
  brake_hydraulics: {
    group: "rest",
    tasks: ["bleed", "check_condition", "clean"],
    // [SRAM] DOT 1 Jahr, Mineralöl 2 Jahre. Das Setup fragt nicht nach der
    // Flüssigkeit — bei Bremsen gilt darum der kürzere Wert.
    intervals: [days("bleed", YEAR)],
  },
  axles: {
    group: "rest",
    tasks: ["grease", "check_torque"],
    intervals: [days("grease", YEAR)], // Fetten: [CUBE], Abstand: eigene Setzung
  },
  headset: {
    group: "rest",
    tasks: ["check_play", "grease"],
    intervals: [days("check_play", YEAR)], // [CUBE]
  },
  bolts_cockpit: {
    group: "rest",
    tasks: ["check_torque", "grease"],
    intervals: [days("check_torque", YEAR)], // [CUBE]
  },
  seatpost: {
    group: "rest",
    tasks: ["grease", "check_torque", "clean"],
    intervals: [days("grease", YEAR)],
  },
  saddle: {
    group: "rest",
    tasks: ["check_condition", "check_torque"],
    intervals: [days("check_condition", YEAR)], // [CUBE]
  },
  bar_tape: {
    group: "rest",
    tasks: ["check_condition", "clean"],
    intervals: [days("check_condition", YEAR)],
  },
  hoods: {
    group: "rest",
    tasks: ["check_condition", "clean"],
    intervals: [days("check_condition", YEAR)],
  },
  small_parts: {
    group: "rest",
    tasks: ["check_condition", "check_torque", "clean"],
    intervals: [days("check_condition", YEAR)],
  },
  cog: {
    group: "cassette",
    tasks: ["check_wear", "clean"],
    intervals: [km("check_wear", INSPECTION_KM)],
    preselected: true,
    onBike: false,
  },
  custom: {
    group: "rest",
    tasks: ["check_condition", "clean", "lubricate", "grease", "check_torque", "inspect"],
    intervals: [],
    onBike: false,
  },
};

/** Alle Teile-Arten (V2) in Anzeige-Reihenfolge. */
export const PART_TYPES = Object.keys(PARTS);

/** Auswahl-Chips je Teil (V2b). */
export const TASKS_BY_PART_TYPE = Object.fromEntries(
  Object.entries(PARTS).map(([partType, part]) => [partType, [...part.tasks, "replace", "custom"]])
);

/** Routing-Gruppe eines Teils; Unbekanntes zählt wie „Rest" (nur draußen).
 *  @param {string|null|undefined} partType @returns {RoutingGroup} */
export function routingGroupOf(partType) {
  return PARTS[partType]?.group ?? "rest";
}

const fitsSetup = (part, setup) => !part.fits || part.fits(setup);
const asDefault = (interval) => ({ ...interval, source: "default" });

/** Vorbefüllter Wartungsplan für ein neues Teil. Leer, wenn es das Teil bei
 *  diesem Setup nicht gibt (z. B. Dichtmilch bei Schlauch).
 *  @param {string} partType @param {EquipmentSetup|null} [setup]
 *  @returns {DefaultInterval[]} */
export function defaultIntervalsFor(partType, setup) {
  const part = PARTS[partType];
  const known = setup ?? {};
  if (!part || !fitsSetup(part, known)) return [];
  const intervals = typeof part.intervals === "function" ? part.intervals(known) : part.intervals;
  return intervals.map(asDefault);
}

/** Vorgeschlagene Teile beim Anlegen eines Rads oder Geräts. Ein Smart-Bike
 *  hat keine — was daran verschleißt, ist je Hersteller verschieden.
 *  @param {EquipmentSetup} setup
 *  @returns {Array<{partType: string, preselected: boolean}>} */
export function defaultPartsForSetup(setup) {
  if (setup.kind === "smart_bike") return [];
  if (setup.kind === "trainer") return [{ partType: "cog", preselected: true }];
  return Object.entries(PARTS)
    .filter(([, part]) => part.onBike !== false && fitsSetup(part, setup))
    .map(([partType, part]) => ({ partType, preselected: part.preselected === true }));
}

/** Schuh-Grenzen in km je Kategorie. */
export const DEFAULT_SHOE_LIMITS = {
  alltag: 650, // [ASICS] unterer Wert, liegt auch in [BROOKS]
  tempo: 500, // [BROOKS] unterer Wert: leichterer Schaum
  trail: 500, // [BROOKS] unterer Wert: raueres Gelände
  wettkampf: 400, // eigene Setzung
};

/** @param {string|null|undefined} category @returns {DefaultInterval[]} */
export function defaultIntervalsForShoe(category) {
  return [asDefault(km("replace", DEFAULT_SHOE_LIMITS[category] ?? DEFAULT_SHOE_LIMITS.alltag))];
}
