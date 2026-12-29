import { useState, type FormEvent } from "react";
import { useOwnEquipment } from "../../api/hooks/useEquipment";
import { useCatalogParts, useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import type { CatalogPart } from "../../api/supabase/part-catalog";
import { LABEL_STYLE } from "../settings/section-styles";
import { EquipmentDialog } from "./EquipmentDialog";
import { BOX_STYLE, DANGER_BUTTON_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { PART_LABELS } from "./equipment-tasks";
import {
  addablePartTypes,
  buildPartFields,
  partDraft,
  partErrors,
  partFormFrom,
  partSubtitle,
  searchCatalog,
  setupOf,
  type PartFormState,
} from "./equipment-view-model";
import { ErrorList, FormActions, SelectField, TextField } from "./form-fields";
import { useSubmit } from "./useSubmit";

const MAX_HITS = 8;

interface PartPickerProps {
  form: PartFormState;
  onChange: (patch: Partial<PartFormState>) => void;
}

/** Marke und Modell: erst in der gemeinsamen Liste suchen, sonst selbst
 *  eintragen (= Platzhalter, V1b). */
function PartPicker({ form, onChange }: PartPickerProps) {
  const [isManual, setIsManual] = useState(!form.catalogId && !!form.brand);
  const { parts, isLoading, isError } = useCatalogParts(form.partType);
  const hits = searchCatalog(parts, form.query).slice(0, MAX_HITS);
  const choose = ({ id, brand, model, variant }: CatalogPart) => onChange({ catalogId: id, brand, model, variant, query: "" });

  if (form.catalogId) {
    return (
      <div style={{ ...BOX_STYLE, ...ROW_STYLE, justifyContent: "space-between" }}>
        <span style={TEXT_STYLE}>{partSubtitle(form)}</span>
        <button
          type="button"
          style={GHOST_BUTTON_STYLE}
          onClick={() => onChange({ catalogId: null, brand: "", model: "", variant: "" })}
        >
          Anderes wählen
        </button>
      </div>
    );
  }
  if (isManual) {
    return (
      <div style={{ ...BOX_STYLE, ...STACK_STYLE }}>
        <TextField label="Marke" value={form.brand} onChange={(brand) => onChange({ brand })} />
        <TextField label="Modell" value={form.model} onChange={(model) => onChange({ model })} />
        <TextField label="Größe oder Ausführung (freiwillig)" value={form.variant} onChange={(variant) => onChange({ variant })} />
        <p style={{ ...META_STYLE, margin: 0 }}>Wir zählen es ab sofort mit. In die gemeinsame Liste kommt es später.</p>
        <button
          type="button"
          style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }}
          onClick={() => {
            setIsManual(false);
            onChange({ brand: "", model: "", variant: "" });
          }}
        >
          Doch in der Liste suchen
        </button>
      </div>
    );
  }
  return (
    <div style={{ ...BOX_STYLE, ...STACK_STYLE }}>
      <TextField label="Marke und Modell suchen (freiwillig)" value={form.query} onChange={(query) => onChange({ query })} />
      {isLoading && <p style={META_STYLE}>Lade Liste …</p>}
      {isError && <p style={META_STYLE}>Die Liste lädt gerade nicht. Du kannst das Teil selbst eintragen.</p>}
      {hits.map((hit) => (
        <button key={hit.id} type="button" style={{ ...GHOST_BUTTON_STYLE, textAlign: "left" }} onClick={() => choose(hit)}>
          {partSubtitle(hit)}
        </button>
      ))}
      {!isLoading && !isError && hits.length === 0 && <p style={{ ...META_STYLE, margin: 0 }}>Kein Treffer in der Liste.</p>}
      <button
        type="button"
        style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }}
        onClick={() => {
          setIsManual(true);
          onChange({ query: "" });
        }}
      >
        Selbst eintragen
      </button>
    </div>
  );
}

interface PartFormProps {
  device: Equipment;
  /** null = neues Teil. */
  part: Equipment | null;
  mountedTypes: string[];
  todayISO: string;
  onClose: () => void;
}

export function PartForm({ device, part, mountedTypes, todayISO, onClose }: PartFormProps) {
  const [types] = useState(() => addablePartTypes(device, mountedTypes));
  const [initial] = useState(() => partFormFrom(part, device, types[0]));
  const [form, setForm] = useState(initial);
  const { isPending, errors, submit } = useSubmit();
  const { save } = useEquipmentSetup();
  const { update, remove } = useOwnEquipment();
  const onChange = (patch: Partial<PartFormState>) => setForm((current) => ({ ...current, ...patch }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const fields = buildPartFields(form, device, part);
    const write = () =>
      part
        ? update(part.id, fields)
        : save({ deviceId: device.id, parts: [partDraft(form.partType, setupOf(device), fields)] });
    void submit(partErrors(form, part, todayISO), write, onClose);
  };
  const onRemove = () => {
    if (!part || !window.confirm(`„${part.name}“ wirklich entfernen? Wartungsplan und Stand sind dann weg.`)) return;
    void submit([], () => remove(part.id), onClose);
  };

  return (
    <EquipmentDialog title={part ? `${part.name} ändern` : "Teil hinzufügen"} isDirty={form !== initial} onClose={onClose}>
      {(requestClose) => (
        <form onSubmit={onSubmit} style={STACK_STYLE} noValidate>
          {!part && (
            <SelectField
              label="Welches Teil?"
              value={form.partType}
              options={types.map((type) => [type, PART_LABELS[type]])}
              onChange={(partType) => onChange({ partType, catalogId: null, brand: "", model: "", variant: "", query: "" })}
            />
          )}
          {form.partType === "custom" && <TextField label="Name" value={form.name} onChange={(name) => onChange({ name })} />}
          <div>
            <div style={LABEL_STYLE}>Marke und Modell</div>
            <PartPicker key={form.partType} form={form} onChange={onChange} />
          </div>
          {device.installedAt && (
            <label style={TEXT_STYLE}>
              <input
                type="checkbox"
                checked={form.sincePurchase}
                onChange={(event) => onChange({ sincePurchase: event.target.checked })}
              />{" "}
              seit dem Kauf verbaut
            </label>
          )}
          {!form.sincePurchase && (
            <TextField
              label="Eingebaut am"
              type="date"
              max={todayISO}
              value={form.installedOn}
              onChange={(installedOn) => onChange({ installedOn })}
              hint="Ab diesem Tag zählen die km."
            />
          )}
          <ErrorList errors={errors} />
          <FormActions submitLabel="Speichern" isPending={isPending} onCancel={requestClose}>
            {part && (
              <button type="button" onClick={onRemove} disabled={isPending} style={DANGER_BUTTON_STYLE}>
                Entfernen
              </button>
            )}
          </FormActions>
        </form>
      )}
    </EquipmentDialog>
  );
}
