import { BOX_STYLE, DANGER_BUTTON_STYLE, STACK_STYLE } from "./equipment-styles";
import { ChoiceField, SelectField } from "./form-fields";
import { PartPicker } from "./PartPicker";
import { isTyre } from "./tyre";
import { TyreFields } from "./TyreFields";
import { newSwap, slotOptions, slotPartType, stockOptions, swapNextOptions, type ServiceContext, type SwapForm } from "./service-view-model";

interface SwapFieldsProps {
  swap: SwapForm;
  context: ServiceContext;
  onChange: (swap: SwapForm) => void;
  /** Fehlt beim einzigen Tausch. */
  onRemove?: () => void;
}

/** Ein Tausch: welches Teil, was kommt hin, wohin mit dem alten. */
export function SwapFields({ swap, context, onChange, onRemove }: SwapFieldsProps) {
  const { slot, next } = swap;
  const nextOptions = swapNextOptions(slot, context);
  const hasOld = context.parts.some((part) => part.id === slot);
  return (
    <div style={{ ...BOX_STYLE, ...STACK_STYLE }}>
      <SelectField label="Welches Teil?" value={slot} options={slotOptions(context)} onChange={(value) => onChange(newSwap(value))} />
      {slot && (
        <>
          <ChoiceField label="Was kommt hin?" value={next} options={nextOptions} onChange={(value) => onChange({ ...swap, next: value })} />
          {next === "other" && (
            <PartPicker
              key={slot}
              isRequired
              form={{ ...swap, partType: slotPartType(slot, context.parts) ?? "custom" }}
              onChange={({ partType: _partType, ...patch }) => onChange({ ...swap, ...patch })}
            />
          )}
          {next === "other" && isTyre(slotPartType(slot, context.parts)) && (
            <TyreFields value={swap} onChange={(patch) => onChange({ ...swap, ...patch })} />
          )}
          {next === "stock" && (
            <SelectField
              label="Welches aus dem Lager?"
              value={swap.stockId}
              options={[["", "Bitte wählen"], ...stockOptions(slot, context)]}
              onChange={(stockId) => onChange({ ...swap, stockId })}
            />
          )}
          {hasOld && (
            <ChoiceField
              label="Wohin mit dem alten?"
              value={swap.removedTo}
              options={[
                ["archive", "Weg damit (Archiv)"],
                ["stock", "Ins Lager, für später"],
              ]}
              onChange={(removedTo) => onChange({ ...swap, removedTo })}
            />
          )}
        </>
      )}
      {onRemove && (
        <button type="button" style={{ ...DANGER_BUTTON_STYLE, alignSelf: "flex-start" }} onClick={onRemove}>
          Diesen Tausch rausnehmen
        </button>
      )}
    </div>
  );
}
