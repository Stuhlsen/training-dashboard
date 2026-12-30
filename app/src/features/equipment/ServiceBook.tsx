import { useMemo, useState, type FormEvent } from "react";
import { useServiceBook } from "../../api/hooks/useServiceBook";
import type { Equipment } from "../../api/supabase/equipment";
import type { ServiceEntry } from "../../api/supabase/equipment-service-log";
import { odometerReader } from "../../core/equipment-overview.js";
import { fmtDateFull } from "../../core/format.js";
import type { Ride } from "../../types.js";
import { EntryFields } from "./EntryFields";
import { EquipmentDialog } from "./EquipmentDialog";
import { BOX_STYLE, DANGER_BUTTON_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { ErrorList, FormActions } from "./form-fields";
import {
  buildEntryPatch,
  cancelPlan,
  entryFormFrom,
  entryLines,
  entryMeta,
  entryPatchErrors,
  hasSwap,
  servicesOf,
  type EntryForm,
  type ServiceContext,
} from "./service-view-model";
import { useSubmit } from "./useSubmit";

interface EntryCardProps {
  entry: ServiceEntry;
  lines: string[];
  meta: string;
  isBusy: boolean;
  onEdit: () => void;
  onCancel: () => void;
}

function EntryCard({ entry, lines, meta, isBusy, onEdit, onCancel }: EntryCardProps) {
  const date = fmtDateFull(entry.servicedOn);
  const isVoided = !!entry.voidedAt;
  return (
    <li style={{ ...BOX_STYLE, opacity: isVoided ? 0.6 : 1 }}>
      <div style={{ ...ROW_STYLE, justifyContent: "space-between" }}>
        <strong style={{ ...TEXT_STYLE, color: "var(--ink)" }}>{date}</strong>
        {isVoided && <span style={META_STYLE}>storniert, zählt nicht</span>}
      </div>
      <div style={{ ...META_STYLE, margin: "4px 0 8px" }}>{meta}</div>
      {lines.map((line) => (
        <p key={line} style={{ ...TEXT_STYLE, textDecoration: isVoided ? "line-through" : "none" }}>
          {line}
        </p>
      ))}
      {entry.note && <p style={{ ...TEXT_STYLE, marginTop: 6, color: "var(--ink-3)", overflowWrap: "anywhere" }}>{entry.note}</p>}
      {!isVoided && (
        <div style={{ ...ROW_STYLE, marginTop: 10 }}>
          <button type="button" style={GHOST_BUTTON_STYLE} onClick={onEdit} aria-label={`Bearbeiten: ${date}, ${lines[0] ?? ""}`}>
            Bearbeiten
          </button>
          <button
            type="button"
            style={DANGER_BUTTON_STYLE}
            onClick={onCancel}
            disabled={isBusy}
            aria-label={`Stornieren: ${date}, ${lines[0] ?? ""}`}
          >
            Stornieren
          </button>
        </div>
      )}
    </li>
  );
}

interface EntryEditFormProps {
  entry: ServiceEntry;
  form: EntryForm;
  context: ServiceContext;
  equipment: Equipment[];
  readOdometer: (dateISO: string) => number | null;
  onChange: (patch: Partial<EntryForm>) => void;
  onClose: () => void;
}

/** Angaben zum Vorgang ändern. Die Arbeiten selbst stehen fest. */
function EntryEditForm({ entry, form, context, equipment, readOdometer, onChange, onClose }: EntryEditFormProps) {
  const { isPending, errors, submit } = useSubmit();
  const { update } = useServiceBook();
  const computedKm = form.date ? readOdometer(form.date) : null;
  const isDateFixed = hasSwap(entry);
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void submit(entryPatchErrors(form, entry, context), () => update(entry.id, buildEntryPatch(form, computedKm)), onClose);
  };
  return (
    <form onSubmit={onSubmit} style={STACK_STYLE} noValidate>
      <p style={TEXT_STYLE}>{entryLines(entry, equipment, context.intervals).join(" · ")}</p>
      <p style={{ ...META_STYLE, margin: 0 }}>
        {isDateFixed ? "Teile und Datum stimmen nicht?" : "Die Arbeiten stimmen nicht?"} Dann storniere den Eintrag und trag ihn neu
        ein.
      </p>
      <EntryFields
        form={form}
        kind={entry.entryKind}
        computedKm={computedKm}
        todayISO={context.todayISO}
        isDateFixed={isDateFixed}
        onChange={onChange}
      />
      <ErrorList errors={errors} />
      <FormActions submitLabel="Speichern" isPending={isPending} onCancel={onClose} />
    </form>
  );
}

interface ServiceBookProps {
  context: ServiceContext;
  /** Auch Ausgemustertes: alte Einträge nennen es beim Namen. */
  equipment: Equipment[];
  rides: Ride[] | null;
  /** Von Hand zugeordnete Fahrten. */
  overrides: Record<string, string>;
  onClose: () => void;
}

export function ServiceBook({ context, equipment, rides, overrides, onClose }: ServiceBookProps) {
  const { device, entries, intervals } = context;
  const readOdometer = useMemo(
    () => odometerReader(device, equipment, rides, overrides),
    [device, equipment, rides, overrides],
  );
  const [withVoided, setWithVoided] = useState(false);
  const [editing, setEditing] = useState<{ entry: ServiceEntry; initial: EntryForm; form: EntryForm } | null>(null);
  const { isPending, errors, setErrors, submit } = useSubmit();
  const { cancel } = useServiceBook();
  const shown = servicesOf(device.id, entries, withVoided);
  const voidedCount = servicesOf(device.id, entries, true).filter((entry) => entry.voidedAt).length;

  const onEdit = (entry: ServiceEntry) => {
    const initial = entryFormFrom(entry);
    setErrors([]);
    setEditing({ entry, initial, form: initial });
  };
  const onCancelEntry = (entry: ServiceEntry) => {
    const plan = cancelPlan(entry, entries, equipment);
    if ("blocked" in plan) {
      setErrors([plan.blocked]);
      return;
    }
    const swapText = plan.moves.length > 0 ? " Die Teile wandern dahin zurück, wo sie vorher waren." : "";
    if (!window.confirm(`Diesen Eintrag stornieren? Er zählt dann nicht mehr.${swapText}`)) return;
    void submit([], () => cancel(entry.id, plan.moves), () => undefined);
  };

  return (
    <EquipmentDialog title={`Servicebuch: ${device.name}`} isDirty={!!editing && editing.form !== editing.initial} onClose={onClose}>
      {() =>
        editing ? (
          <EntryEditForm
            entry={editing.entry}
            form={editing.form}
            context={context}
            equipment={equipment}
            readOdometer={readOdometer}
            onChange={(patch) => setEditing((current) => current && { ...current, form: { ...current.form, ...patch } })}
            onClose={() => setEditing(null)}
          />
        ) : (
          <div style={STACK_STYLE}>
            {errors.length > 0 && <ErrorList errors={errors} />}
            {voidedCount > 0 && (
              <label style={TEXT_STYLE}>
                <input type="checkbox" checked={withVoided} onChange={(event) => setWithVoided(event.target.checked)} /> Stornierte
                zeigen ({voidedCount})
              </label>
            )}
            {shown.length === 0 && <p style={TEXT_STYLE}>Hier steht noch nichts.</p>}
            <ol style={{ ...STACK_STYLE, gap: 10, listStyle: "none", margin: 0, padding: 0 }}>
              {shown.map((entry) => (
                <EntryCard
                  key={entry.id}
                  entry={entry}
                  lines={entryLines(entry, equipment, intervals)}
                  meta={entryMeta(entry, readOdometer(entry.servicedOn))}
                  isBusy={isPending}
                  onEdit={() => onEdit(entry)}
                  onCancel={() => onCancelEntry(entry)}
                />
              ))}
            </ol>
          </div>
        )
      }
    </EquipmentDialog>
  );
}
