/* ============================================================
   FEATURES/LOGBOOK/LOGBOOK-VIEW-MODEL.TS — reine Ableitungen für das
   Fahrtenbuch (kein DOM, kein Fetch — Muster wie events-view-model.ts).

   Port von assets/js/ui/table.js (Filter/Sort/Wetter-Klassifikation).
   Die Befinden-Spalte (RPE/Feel, editierbar) ist NICHT mit portiert —
   sie wurde in der Vanilla-Version bereits in Commit c26e44c entfernt
   (dokumentierter, bisher unbehobener Feature-Verlust, s.
   docs/offene-punkte.md "Ist-Typerkennung / Blockerkennung / FTP-Historie").
   11b portiert den AKTUELLEN Vanilla-Stand 1:1, fixt das nicht nebenbei.
   ============================================================ */

import { weekSortIndex } from "../../core/aggregate.js";
import { ridesForSport } from "../../core/activity-sport.js";
import { assignableEquipment, equipmentFor, withRideKeys } from "../../core/equipment-wear.js";
import { weekIndex } from "../../config";
import type { Equipment } from "../../api/supabase/equipment";

type Ride = import("../../types.js").Ride;

export interface LogbookColumn {
  key: string;
  label: string;
  sortKey?: string;
  noSort?: boolean;
  /** Glossar-Key für einen Erklär-Tooltip am Spaltenkopf (`glossary.ts`).
   *  Nur echte Kürzel — Datum/Einheit/Typ/km/min bleiben ohne. */
  termKey?: string;
}

/** 1:1 aus table.js::COLS (plus `termKey` für die Erklär-Tooltips). */
export const COLUMNS: LogbookColumn[] = [
  { key: "dateShort", label: "Datum", sortKey: "dateISO" },
  { key: "week", label: "Woche" },
  { key: "name", label: "Einheit" },
  { key: "typ", label: "Typ" },
  { key: "km", label: "km" },
  { key: "min", label: "min" },
  { key: "kmh", label: "km/h" },
  { key: "hf", label: "Ø HF", termKey: "hf" },
  { key: "hfMax", label: "HF-Max", termKey: "hf" },
  { key: "kad", label: "Kadenz", termKey: "cadence" },
  { key: "watt", label: "Ø W" },
  { key: "np", label: "NP", termKey: "np" },
  { key: "trimp", label: "TRIMP", termKey: "trimp" },
  { key: "ctl", label: "CTL", termKey: "ctl" },
  { key: "weather", label: "Wetter", noSort: true },
];

/** Überschrift der Ausrüstungs-Spalte (Fahrplan 35 E6). */
export const EQUIPMENT_LABEL = { ride: "Rad", run: "Schuhe" } as const;

/** Alle Spalten; mit `sport` steht das Rad bzw. der Schuh hinter dem Typ. */
export function columnsFor(sport: keyof typeof EQUIPMENT_LABEL | null): LogbookColumn[] {
  if (!sport) return COLUMNS;
  return COLUMNS.flatMap((column) =>
    column.key === "typ" ? [column, { key: "equipment", label: EQUIPMENT_LABEL[sport], noSort: true }] : [column],
  );
}

export type KeyedRide = Ride & { rideKey: string };

/** Fahrten einer Sportart mit ihrem Schlüssel. Der Schlüssel entsteht aus der
 *  ganzen Liste (s. `withRideKeys`), darum erst danach filtern. */
export const keyedRides = (ridesAll: Ride[], sport: "ride" | "run" | "swim" | "other"): KeyedRide[] =>
  ridesForSport(withRideKeys(ridesAll), sport);

export interface EquipmentChoice {
  /** Gewähltes Gerät; "" = keins. */
  value: string;
  /** Wer das wählt, nimmt die Zuordnung zurück; "" = es gibt keinen Standard. */
  defaultId: string;
  options: Array<[id: string, label: string]>;
}

/** Womit wurde diese Fahrt gefahren, und was stünde zur Wahl? null, wenn es
 *  dafür nichts Passendes gibt. */
export function equipmentChoice(
  ride: KeyedRide,
  equipment: Equipment[],
  overrides: Record<string, string>,
): EquipmentChoice | null {
  const current = equipmentFor(ride, equipment, overrides);
  const standard = equipmentFor(ride, equipment, {});
  const assignable = assignableEquipment(ride, equipment);
  // Ein später geändertes Kaufdatum darf eine Zuordnung nicht verstecken.
  const items = current && !assignable.includes(current) ? [...assignable, current] : assignable;
  if (items.length === 0) return null;

  const isOnly = items.length === 1;
  const options = items.map(({ id, name }): [string, string] => [
    id,
    id === standard?.id && !isOnly ? `${name} (Standard)` : name,
  ]);
  return {
    value: current?.id ?? "",
    defaultId: standard?.id ?? "",
    options: standard ? options : [["", "nicht zugeordnet"], ...options],
  };
}

export type SortDir = "asc" | "desc";

export interface SortState {
  col: string;
  dir: SortDir;
}

export const DEFAULT_SORT: SortState = { col: "dateISO", dir: "desc" };

/** Phasen-Filterknöpfe: "Alle" + jede in den Fahrten vorkommende Phase,
 *  Reihenfolge wie im Datensatz (keine eigene Sortierung, wie im Original). */
export function getPhaseOptions(rides: Ride[]): string[] {
  const phases = new Set<string>();
  for (const r of rides) if (r.phase) phases.add(r.phase);
  return ["Alle", ...phases];
}

export function filterRides<T extends Ride>(rides: T[], phase: string, search: string): T[] {
  let r = rides;
  if (phase !== "Alle") r = r.filter((x) => x.phase === phase);
  if (search) {
    const s = search.toLowerCase();
    r = r.filter(
      (x) => (x.name || "").toLowerCase().includes(s) || (x.typ || "").toLowerCase().includes(s),
    );
  }
  return r;
}

/** Klickt man dieselbe Spalte erneut an, dreht sich die Richtung um — sonst
 *  startet die neue Spalte mit "desc" fürs Datum, sonst "asc" (wie table.js). */
export function nextSort(current: SortState, col: string): SortState {
  if (current.col === col) return { col, dir: current.dir === "asc" ? "desc" : "asc" };
  return { col, dir: col === "dateISO" ? "desc" : "asc" };
}

export function sortRides<T extends Ride>(rides: T[], sort: SortState): T[] {
  const sorted = [...rides];
  sorted.sort((a, b) => {
    let va: unknown;
    let vb: unknown;
    if (sort.col === "week") {
      va = weekSortIndex(a.week ?? "", weekIndex);
      vb = weekSortIndex(b.week ?? "", weekIndex);
    } else {
      va = (a as unknown as Record<string, unknown>)[sort.col];
      vb = (b as unknown as Record<string, unknown>)[sort.col];
    }
    if (va == null) return 1;
    if (vb == null) return -1;
    if (typeof va === "string" && typeof vb === "string") {
      return sort.dir === "asc" ? va.localeCompare(vb) : vb.localeCompare(va);
    }
    return sort.dir === "asc"
      ? (va as number) - (vb as number)
      : (vb as number) - (va as number);
  });
  return sorted;
}

/** Rohes Wetter-Objekt aus rides.json (weich getypt wie `Ride["weather"]`
 *  selbst, s. types.js). */
export interface RideWeather {
  temp: number;
  tempFeel?: number;
  windSpeed?: number;
  wind?: number;
  windDir?: number;
  humidity?: number;
  precip?: number;
  cloudCover?: number | null;
  weatherCode?: number;
}

export interface WeatherCellInfo {
  color: string;
  condLabel: string;
  windKmh: number;
}

/** 1:1 aus table.js::_renderTable's Wetter-Zellen-IIFE — Ampel-Einstufung
 *  über Hitze/Kälte/Wind/Regen. Farbtokens auf die React-Palette gemappt
 *  (--red/--gold/--green → --danger/--warn/--ok, s. app/src/styles/tokens.css). */
export function classifyWeather(w: RideWeather): WeatherCellInfo {
  const hot = w.temp > 32;
  const cold = w.temp < 5;
  const windy = (w.windSpeed || w.wind || 0) > 30;
  const rainy = (w.precip || 0) > 0.5;
  const bad = (hot ? 1 : 0) + (cold ? 1 : 0) + (windy ? 1 : 0) + (rainy ? 1 : 0);
  const severe = bad >= 2 || hot || (windy && rainy);
  return {
    color: severe ? "var(--danger)" : bad === 1 ? "var(--warn)" : "var(--ok)",
    condLabel: severe ? "❌ Schwierige Bedingungen" : bad === 1 ? "⚠️ Suboptimal" : "✅ Gute Bedingungen",
    windKmh: Math.round(w.windSpeed || 0),
  };
}
