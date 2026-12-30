import { useMemo, useState, type FormEvent } from "react";
import { useServiceBook, type ServiceReceipt } from "../../api/hooks/useServiceBook";
import type { Equipment } from "../../api/supabase/equipment";
import type { ServiceEntryKind } from "../../api/supabase/equipment-service-log";
import { odometerReader } from "../../core/equipment-overview.js";
import type { Ride } from "../../types.js";
import { LABEL_STYLE } from "../settings/section-styles";
import { EntryFields } from "./EntryFields";
import { EquipmentDialog } from "./EquipmentDialog";
import { BOX_STYLE, GHOST_BUTTON_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { TASK_LABELS } from "./equipment-tasks";
import { intervalTitle } from "./equipment-view-model";
import { ChipsField, ChoiceField, ErrorList, FormActions } from "./form-fields";
import {
  buildService,
  careChoices,
  KIND_LABELS,
  newSwap,
  resetChoices,
  serviceErrors,
  serviceForm,
  WHOLE_BIKE_TASKS,
  wholeLabel,
  type ServiceContext,
  type ServiceForm,
} from "./service-view-model";
import { SwapFields } from "./SwapFields";
import { useSubmit } from "./useSubmit";

const KIND_OPTIONS = Object.entries(KIND_LABELS) as Array<[ServiceEntryKind, string]>;

interface SectionProps {
  form: ServiceForm;
  context: ServiceContext;
  onChange: (patch: Partial<ServiceForm>) => void;
}

function CareSection({ form, context, onChange }: SectionProps) {
  const { device, parts, intervals } = context;
  const resets = resetChoices(form, context);
  const toggle = (id: string) =>
    onChange({ skipped: form.skipped.includes(id) ? form.skipped.filter((other) => other !== id) : [...form.skipped, id] });
  return (
    <div>
      <div style={LABEL_STYLE}>{form.kind === "workshop" ? "Was wurde gemacht?" : "Was hast du gemacht?"}</div>
      <div style={{ ...STACK_STYLE, gap: 8 }}>
        {parts.map((part) => {
          const chosen = form.care[part.id] ?? [];
          return (
            <details key={part.id} style={BOX_STYLE}>
              <summary style={{ ...TEXT_STYLE, cursor: "pointer" }}>
                {part.name}
                {chosen.length > 0 && ` · ${chosen.length} gewählt`}
              </summary>
              <div style={{ marginTop: 10 }}>
                <ChipsField
                  label={`Arbeiten an: ${part.name}`}
                  values={chosen}
                  options={careChoices(part, intervals)}
                  onChange={(tasks) => onChange({ care: { ...form.care, [part.id]: tasks } })}
                />
              </div>
            </details>
          );
        })}
        <div style={BOX_STYLE}>
          <ChipsField
            label={wholeLabel(device)}
            values={form.bikeTasks}
            options={WHOLE_BIKE_TASKS.map((task) => [task, TASK_LABELS[task]])}
            onChange={(bikeTasks) => onChange({ bikeTasks })}
          />
        </div>
      </div>
      {resets.length > 0 && (
        <fieldset style={{ border: "none", margin: "14px 0 0", padding: 0 }}>
          <legend style={{ ...LABEL_STYLE, padding: 0 }}>Diese Erinnerungen fangen neu an</legend>
          {resets.map(({ interval, part, checked }) => (
            <label key={interval.id} style={{ ...TEXT_STYLE, display: "block", padding: "4px 0" }}>
              <input type="checkbox" checked={checked} onChange={() => toggle(interval.id)} /> {part.name}: {intervalTitle(interval)}
            </label>
          ))}
        </fieldset>
      )}
    </div>
  );
}

function SwapSection({ form, context, onChange }: SectionProps) {
  const { swaps } = form;
  return (
    <div>
      <div style={LABEL_STYLE}>{form.kind === "workshop" ? "Was wurde getauscht? (freiwillig)" : "Was hast du getauscht?"}</div>
      <div style={STACK_STYLE}>
        {swaps.map((swap, index) => (
          <SwapFields
            key={index}
            swap={swap}
            context={context}
            onChange={(next) => onChange({ swaps: swaps.map((other, i) => (i === index ? next : other)) })}
            onRemove={swaps.length > 1 ? () => onChange({ swaps: swaps.filter((_, i) => i !== index) }) : undefined}
          />
        ))}
        <button
          type="button"
          style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }}
          onClick={() => onChange({ swaps: [...swaps, newSwap("")] })}
        >
          Noch ein Teil
        </button>
      </div>
    </div>
  );
}

interface ServiceLogDialogProps {
  context: ServiceContext;
  equipment: Equipment[];
  rides: Ride[] | null;
  /** Von Hand zugeordnete Fahrten. */
  overrides: Record<string, string>;
  /** Gesetzt = gleich als Tausch dieses Teils öffnen. */
  swapPartId?: string;
  onSaved: (receipt: ServiceReceipt) => void;
  onClose: () => void;
}

/** „Service eintragen": Pflege, Tausch oder Werkstatt (K4 A3). */
export function ServiceLogDialog({ context, equipment, rides, overrides, swapPartId, onSaved, onClose }: ServiceLogDialogProps) {
  const { device } = context;
  const readOdometer = useMemo(
    () => odometerReader(device, equipment, rides, overrides),
    [device, equipment, rides, overrides],
  );
  const [initial] = useState(() => serviceForm(swapPartId ? "swap" : "care", context.todayISO, swapPartId));
  const [form, setForm] = useState(initial);
  const { isPending, errors, submit } = useSubmit();
  const { save } = useServiceBook();
  const onChange = (patch: Partial<ServiceForm>) => setForm((current) => ({ ...current, ...patch }));
  const computedKm = form.date ? readOdometer(form.date) : null;

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const write = async () => {
      const result = await save(buildService(form, context, computedKm));
      if (result.ok) onSaved(result.receipt);
      return result;
    };
    void submit(serviceErrors(form, context), write, onClose);
  };

  return (
    <EquipmentDialog title={`Service: ${device.name}`} isDirty={form !== initial} onClose={onClose}>
      {(requestClose) => (
        <form onSubmit={onSubmit} style={STACK_STYLE} noValidate>
          <ChoiceField label="Was war es?" value={form.kind} options={KIND_OPTIONS} onChange={(kind) => onChange({ kind })} />
          {form.kind !== "swap" && <CareSection form={form} context={context} onChange={onChange} />}
          {form.kind !== "care" && <SwapSection form={form} context={context} onChange={onChange} />}
          <EntryFields form={form} kind={form.kind} computedKm={computedKm} todayISO={context.todayISO} onChange={onChange} />
          <ErrorList errors={errors} />
          <FormActions submitLabel="Eintragen" isPending={isPending} onCancel={requestClose} />
        </form>
      )}
    </EquipmentDialog>
  );
}
