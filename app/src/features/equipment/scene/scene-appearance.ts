/* Was das 3D-Rad wie zeigt (Fahrplan 37, V3). Der Stand selbst kommt fertig
   aus core/equipment-wear.js, hier wird nur zugeordnet. */

import type { EquipmentItemView } from "../equipment-types";
import { BIKE_PARTS, HIDDEN_BY } from "./bike-parts-map";

export type Status = EquipmentItemView["status"];
export type Urgent = Extract<Status, "due" | "soon">;
/** Fehlt ein Bauteil, behält es seine Originalfarbe (abgedunkelt). */
export type Tone = Urgent | "selected";
export interface Look {
  tone: Tone | null;
  opacity: number;
}

/** Verdeckendes bleibt nur angedeutet. */
export const GHOST_OPACITY = 0.12;
/** Gehört es selbst zur Auswahl, muss man es noch erkennen. */
const SEMI_OPACITY = 0.4;

const RANK: Record<Status, number> = { due: 3, soon: 2, ok: 1, unknown: 0 };

const isUrgent = (status: Status): status is Urgent => status === "due" || status === "soon";

/** Je Teile-Art der dringendste Stand. */
export function statusByPartType(parts: ReadonlyArray<{ item: { partType: string | null }; status: Status }>): Record<string, Status> {
  return parts.reduce<Record<string, Status>>((result, { item: { partType }, status }) => {
    if (!partType || (partType in result && RANK[result[partType]] >= RANK[status])) return result;
    return { ...result, [partType]: status };
  }, {});
}

/** Fällige zuerst, dann baldige. */
export function urgentPartTypes(statuses: Record<string, Status>): Array<[string, Urgent]> {
  return Object.entries(statuses)
    .filter((entry): entry is [string, Urgent] => isUrgent(entry[1]))
    .sort((a, b) => RANK[b[1]] - RANK[a[1]]);
}

function tonesOf(statuses: Record<string, Status>, selected: string | null): Record<string, Tone> {
  return Object.fromEntries(
    Object.entries(BIKE_PARTS).flatMap(([partType, bodies]) => {
      const status = statuses[partType];
      const tone = status && isUrgent(status) ? status : partType === selected ? "selected" : null;
      return tone ? bodies.map((body) => [body, tone]) : [];
    }),
  );
}

/** Farbe und Durchsicht je Bauteil. Fehlt eines, sieht es aus wie immer. */
export function sceneAppearance(statuses: Record<string, Status>, selected: string | null): Record<string, Look> {
  const tones = tonesOf(statuses, selected);
  const chosen = new Set(BIKE_PARTS[selected ?? ""] ?? []);
  const covers = new Set([...chosen].flatMap((body) => HIDDEN_BY[body] ?? []));
  return Object.fromEntries(
    [...new Set([...Object.keys(tones), ...covers])].map((body) => {
      const opacity = !covers.has(body) ? 1 : chosen.has(body) ? SEMI_OPACITY : GHOST_OPACITY;
      return [body, { tone: tones[body] ?? null, opacity }];
    }),
  );
}
