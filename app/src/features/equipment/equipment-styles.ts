import type { CSSProperties } from "react";
import { PILL_BUTTON_STYLE } from "../../components/pill-style";

/* Geteilte Stile des Ausrüstungs-Tabs. Felder und Überschriften kommen aus
   ../settings/section-styles. */

export const GHOST_BUTTON_STYLE: CSSProperties = {
  ...PILL_BUTTON_STYLE,
  background: "transparent",
  color: "var(--ink-2)",
  fontSize: ".78rem",
  padding: "7px 14px",
};

/** Ghost direkt auf dem Seitengrund braucht eine Füllung (DESIGN.md). */
export const GHOST_ON_PAGE_STYLE: CSSProperties = { ...GHOST_BUTTON_STYLE, background: "var(--glass)" };

export const PRIMARY_BUTTON_STYLE: CSSProperties = {
  ...GHOST_BUTTON_STYLE,
  border: "1px solid var(--accent)",
  background: "var(--accent)",
  color: "#17110a",
};

export const DANGER_BUTTON_STYLE: CSSProperties = { ...GHOST_BUTTON_STYLE, color: "var(--danger)" };

export const TEXT_STYLE: CSSProperties = {
  margin: 0,
  fontFamily: "var(--font-body)",
  fontSize: ".85rem",
  lineHeight: 1.5,
  color: "var(--ink-2)",
};

export const META_STYLE: CSSProperties = {
  fontFamily: "var(--font-mono)",
  fontSize: ".68rem",
  color: "var(--ink-3)",
};

export const ROW_STYLE: CSSProperties = { display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 };

export const STACK_STYLE: CSSProperties = { display: "flex", flexDirection: "column", gap: 14 };

export const BOX_STYLE: CSSProperties = {
  padding: "12px 14px",
  border: "1px solid var(--hair)",
  borderRadius: "var(--radius-sm)",
  background: "rgba(255,255,255,.03)",
};

/** Abgeschaltet sieht man es auch. */
export const disabledStyle = (isDisabled: boolean): CSSProperties =>
  isDisabled ? { opacity: 0.5, cursor: "default" } : {};
