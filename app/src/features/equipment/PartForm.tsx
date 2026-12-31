import { useState, type FormEvent } from "react";
import { useOwnEquipment } from "../../api/hooks/useEquipment";
import { useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import { LABEL_STYLE } from "../settings/section-styles";
import { EquipmentDialog } from "./EquipmentDialog";
import { DANGER_BUTTON_STYLE, META_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { PART_LABELS } from "./equipment-tasks";
import {
  addablePartTypes,
  buildPartFields,
  partDraft,
  partErrors,
  partFormFrom,
  setupOf,
  type PartFormState,
} from "./equipment-view-model";
import { ErrorList, FormActions, SelectField, TextField } from "./form-fields";
import { PartPicker } from "./PartPicker";
import { EMPTY_TYRE, isTyre } from "./tyre";
import { TyreFields } from "./TyreFields";
import { useSubmit } from "./useSubmit";

interface PartFormProps {
  device: Equipment;
  /** null = neues Teil. */
  part: Equipment | null;
  mountedTypes: string[];
  /** Steht der Einbau im Servicebuch? Dann gilt das Datum von dort. */
  isBooked: boolean;
  todayISO: string;
  onClose: () => void;
}

export function PartForm({ device, part, mountedTypes, isBooked, todayISO, onClose }: PartFormProps) {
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
              onChange={(partType) => onChange({ partType, catalogId: null, brand: "", model: "", variant: "", query: "", ...EMPTY_TYRE })}
            />
          )}
          {form.partType === "custom" && <TextField label="Name" value={form.name} onChange={(name) => onChange({ name })} />}
          <div>
            <div style={LABEL_STYLE}>Marke und Modell</div>
            <PartPicker key={form.partType} form={form} onChange={onChange} />
          </div>
          {isTyre(form.partType) && <TyreFields value={form} onChange={onChange} />}
          {isBooked && <p style={{ ...META_STYLE, margin: 0 }}>Wann es eingebaut wurde, steht im Servicebuch.</p>}
          {!isBooked && device.installedAt && (
            <label style={TEXT_STYLE}>
              <input
                type="checkbox"
                checked={form.sincePurchase}
                onChange={(event) => onChange({ sincePurchase: event.target.checked })}
              />{" "}
              seit dem Kauf verbaut
            </label>
          )}
          {!isBooked && !form.sincePurchase && (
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
