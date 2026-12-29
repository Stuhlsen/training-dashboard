import { useState, type FormEvent } from "react";
import { useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import { EquipmentDialog } from "./EquipmentDialog";
import { STACK_STYLE } from "./equipment-styles";
import { buildIndoorSetup, indoorErrors, indoorFormFrom, MOUNT_QUESTION, type IndoorForm } from "./equipment-view-model";
import { ChoiceField, ErrorList, FormActions, SelectField, TextField } from "./form-fields";
import { useSubmit } from "./useSubmit";

interface IndoorDeviceFormProps {
  /** null = neu anlegen. */
  device: Equipment | null;
  equipment: Equipment[];
  todayISO: string;
  onClose: () => void;
}

/** Rolle oder Smart-Bike anlegen und ändern. */
export function IndoorDeviceForm({ device, equipment, todayISO, onClose }: IndoorDeviceFormProps) {
  const bikes = equipment.filter((item) => item.kind === "bike" && !item.retiredAt);
  const [initial] = useState(() => indoorFormFrom(device, bikes));
  const [form, setForm] = useState<IndoorForm>(initial);
  const { isPending, errors, submit } = useSubmit();
  const { save } = useEquipmentSetup();
  const onChange = (patch: Partial<IndoorForm>) => setForm((current) => ({ ...current, ...patch }));

  const isDefault = !equipment.some(
    (item) => (item.kind === "trainer" || item.kind === "smart_bike") && item.isDefault && item.id !== device?.id,
  );
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const movesRides = !!device?.mountedBikeId && device.mountedBikeId !== (form.mountedBikeId || null);
    if (movesRides && !window.confirm(MOUNT_QUESTION)) return;
    void submit(indoorErrors(form, todayISO), () => save(buildIndoorSetup(form, device, isDefault, equipment)), onClose);
  };

  return (
    <EquipmentDialog title={device ? "Gerät ändern" : "Rolle oder Smart-Bike anlegen"} isDirty={form !== initial} onClose={onClose}>
      {(requestClose) => (
        <form onSubmit={onSubmit} style={STACK_STYLE} noValidate>
          {!device && (
            <ChoiceField
              label="Was ist es?"
              value={form.kind}
              options={[
                ["trainer", "Rolle"],
                ["smart_bike", "Smart-Bike"],
              ]}
              onChange={(kind) => onChange({ kind })}
            />
          )}
          <TextField label="Name" value={form.name} onChange={(name) => onChange({ name })} />
          {form.kind === "trainer" && (
            <>
              <ChoiceField
                label="Wie ist das Rad befestigt?"
                value={form.trainerType}
                options={[
                  ["direct_drive", "Ohne Hinterrad (Direktantrieb)"],
                  ["wheel_on", "Mit Hinterrad auf der Rolle"],
                ]}
                onChange={(trainerType) => onChange({ trainerType })}
              />
              <SelectField
                label="Welches Rad steht darauf?"
                value={form.mountedBikeId}
                options={[["", "keins"], ...bikes.map((bike): [string, string] => [bike.id, bike.name])]}
                onChange={(mountedBikeId) => onChange({ mountedBikeId })}
              />
            </>
          )}
          <TextField
            label="Im Einsatz seit"
            type="date"
            max={todayISO}
            value={form.since}
            onChange={(since) => onChange({ since })}
            hint="Ungefähr reicht. Fahrten davor zählen nicht zu diesem Gerät."
          />
          <ErrorList errors={errors} />
          <FormActions submitLabel="Speichern" isPending={isPending} onCancel={requestClose} />
        </form>
      )}
    </EquipmentDialog>
  );
}
