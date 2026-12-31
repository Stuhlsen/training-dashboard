/* Reifenart und Breite im Formular (Fahrplan 37): daran hängt, welchen
   Reifen das 3D-Rad zeigt. Beides darf leer bleiben. */

import type { Equipment } from "../../api/supabase/equipment";

export type TyreKind = NonNullable<Equipment["tireKind"]>;

/** Wie es im Formular steht; "" = nicht gewählt. */
export interface TyreChoice {
  tireKind: TyreKind | "";
  tireWidth: string;
}

const MIN_WIDTH_MM = 18;
const MAX_WIDTH_MM = 70;

export const EMPTY_TYRE: TyreChoice = { tireKind: "", tireWidth: "" };

export const isTyre = (partType: string | null): boolean => partType === "tire_front" || partType === "tire_rear";

export const tyreChoiceOf = (part: Partial<Pick<Equipment, "tireKind" | "tireWidthMm">>): TyreChoice => ({
  tireKind: part.tireKind ?? "",
  tireWidth: part.tireWidthMm ? String(part.tireWidthMm) : "",
});

/** Zum Speichern. Andere Teile bekommen die Felder gar nicht erst. */
export function tyreFields(partType: string | null, { tireKind, tireWidth }: TyreChoice) {
  if (!isTyre(partType)) return {};
  return { tireKind: tireKind || null, tireWidthMm: Number(tireWidth.trim()) || null };
}

export function tyreError(partType: string | null, tireWidth: string): string | false {
  const text = tireWidth.trim();
  if (!isTyre(partType) || !text) return false;
  const width = Number(text);
  if (Number.isInteger(width) && width >= MIN_WIDTH_MM && width <= MAX_WIDTH_MM) return false;
  return `Die Breite ist eine ganze Zahl zwischen ${MIN_WIDTH_MM} und ${MAX_WIDTH_MM} mm.`;
}
