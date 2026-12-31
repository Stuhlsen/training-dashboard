/* Welche Reifen eingetragen sind. Ohne `three`: die Liste braucht das auch. */

import type { Equipment } from "../../../api/supabase/equipment";

export interface TyreShape {
  isSmooth: boolean;
  widthMm: number;
}
export type Wheel = "front" | "rear";
export type TyreShapes = Partial<Record<Wheel, TyreShape>>;

/** So breit ist der Gravelreifen im Modell (40-622). */
export const MODEL_WIDTH_MM = 40;
const ROAD_WIDTH_MM = 28;
export const WHEELS: Wheel[] = ["front", "rear"];

type TyrePart = { item: Pick<Equipment, "partType" | "tireKind" | "tireWidthMm"> };

/** Nur Räder, die anders aussehen als das Modell. */
export function tyreShapes(parts: readonly TyrePart[]): TyreShapes {
  return Object.fromEntries(
    WHEELS.flatMap((wheel) => {
      const item = parts.find((part) => part.item.partType === `tire_${wheel}`)?.item;
      const isSmooth = item?.tireKind === "road";
      const widthMm = item?.tireWidthMm ?? (isSmooth ? ROAD_WIDTH_MM : MODEL_WIDTH_MM);
      return isSmooth || widthMm !== MODEL_WIDTH_MM ? [[wheel, { isSmooth, widthMm }]] : [];
    }),
  );
}
