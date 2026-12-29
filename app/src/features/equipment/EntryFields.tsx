import type { ServiceEntryKind } from "../../api/supabase/equipment-service-log";
import { formatNumber } from "./equipment-view-model";
import { TextField } from "./form-fields";
import type { EntryForm } from "./service-view-model";

interface EntryFieldsProps {
  form: EntryForm;
  kind: ServiceEntryKind;
  /** Berechneter km-Stand am gewählten Tag. */
  computedKm: number | null;
  todayISO: string;
  /** Beim Tausch hängen die Teile am Datum, darum steht es danach fest. */
  isDateFixed?: boolean;
  onChange: (patch: Partial<EntryForm>) => void;
}

/** Datum, km-Stand, Werkstatt, Kosten, Notiz — beim Eintragen wie beim Ändern. */
export function EntryFields({ form, kind, computedKm, todayISO, isDateFixed, onChange }: EntryFieldsProps) {
  return (
    <>
      {kind === "workshop" && (
        <TextField label="Welche Werkstatt?" value={form.workshopName} onChange={(workshopName) => onChange({ workshopName })} />
      )}
      {!isDateFixed && (
        <TextField label="Wann?" type="date" max={todayISO} value={form.date} onChange={(date) => onChange({ date })} />
      )}
      <TextField
        label="km-Stand"
        numeric
        value={form.odometer ?? (computedKm === null ? "" : formatNumber(computedKm))}
        onChange={(odometer) => onChange({ odometer })}
        hint="Steht nur im Servicebuch. Gezählt wird weiter aus deinen Fahrten."
      />
      <TextField label="Kosten in Euro (freiwillig)" numeric value={form.cost} onChange={(cost) => onChange({ cost })} />
      <TextField label="Notiz (freiwillig)" value={form.note} onChange={(note) => onChange({ note })} />
    </>
  );
}
