import { ChoiceField, TextField } from "./form-fields";
import type { TyreChoice } from "./tyre";

interface TyreFieldsProps {
  value: TyreChoice;
  onChange: (patch: Partial<TyreChoice>) => void;
}

/** Straße oder Gravel, und wie breit. */
export function TyreFields({ value, onChange }: TyreFieldsProps) {
  return (
    <>
      <ChoiceField
        label="Straße oder Gravel? (freiwillig)"
        value={value.tireKind || null}
        options={[
          ["road", "Straße"],
          ["gravel", "Gravel"],
        ]}
        onChange={(tireKind) => onChange({ tireKind })}
      />
      <TextField label="Breite in mm (freiwillig)" value={value.tireWidth} onChange={(tireWidth) => onChange({ tireWidth })} />
    </>
  );
}
