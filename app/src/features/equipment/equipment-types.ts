import type { useEquipmentOverview } from "../../hooks/useEquipmentOverview";

type Overview = ReturnType<typeof useEquipmentOverview>;

/** Gerät mit seinen Teilen, ausgewertet. */
export type DeviceView = Overview["devices"][number];
/** Teil oder Schuh mit Stand und Intervallen. */
export type EquipmentItemView = DeviceView["parts"][number];
