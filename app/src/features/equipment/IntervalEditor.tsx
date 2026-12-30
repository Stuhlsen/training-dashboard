import { useState, type FormEvent } from "react";
import { useOwnIntervals } from "../../api/hooks/useEquipmentCare";
import type { Equipment } from "../../api/supabase/equipment";
import type { EquipmentInterval, IntervalBasis } from "../../api/supabase/equipment-intervals";
import { TASKS_BY_PART_TYPE } from "../../core/equipment-defaults.js";
import { postponePatch } from "../../core/equipment-overview.js";
import { EquipmentDialog } from "./EquipmentDialog";
import { BOX_STYLE, DANGER_BUTTON_STYLE, GHOST_BUTTON_STYLE, META_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { TASK_LABELS } from "./equipment-tasks";
import {
  intervalErrors,
  intervalFieldsFrom,
  intervalTitle,
  parseNumber,
  postponedText,
  remainingText,
  type IntervalDraft,
} from "./equipment-view-model";
import { ErrorList, FormActions, SelectField, TextField } from "./form-fields";
import type { EquipmentItemView } from "./equipment-types";
import { useSubmit } from "./useSubmit";

type IntervalView = EquipmentItemView["intervals"][number];
type Open = { mode: "edit" | "postpone"; id: string } | { mode: "add" } | null;

const NEW_INTERVAL: IntervalDraft = { task: "custom", taskLabel: "", basis: "km", value: "" };

interface IntervalFormProps {
  item: Equipment;
  /** null = neues Intervall. */
  interval: EquipmentInterval | null;
  onDirty: (isDirty: boolean) => void;
  onDone: () => void;
}

function IntervalForm({ item, interval, onDirty, onDone }: IntervalFormProps) {
  const [draft, setDraft] = useState<IntervalDraft>(() =>
    interval
      ? { task: interval.task, taskLabel: interval.taskLabel ?? "", basis: interval.basis, value: String(interval.value) }
      : NEW_INTERVAL,
  );
  const { create, update, remove } = useOwnIntervals();
  const { isPending, errors, submit } = useSubmit();
  const onChange = (patch: Partial<IntervalDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    onDirty(true);
  };
  const tasks: string[] = TASKS_BY_PART_TYPE[item.partType ?? "custom"] ?? ["replace", "custom"];
  // Eine Tätigkeit außerhalb der Auswahl darf beim Ändern nicht verschwinden.
  const options = [...new Set([...tasks, draft.task])].map((task): [string, string] => [task, TASK_LABELS[task] ?? task]);

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const fields = intervalFieldsFrom(draft, interval);
    void submit(
      intervalErrors(draft),
      () => (interval ? update(interval.id, fields) : create({ ...fields, equipmentId: item.id })),
      onDone,
    );
  };
  const onRemove = () => {
    if (interval && window.confirm("Diese Erinnerung wirklich löschen?")) void submit([], () => remove(interval.id), onDone);
  };

  return (
    <form onSubmit={onSubmit} style={{ ...STACK_STYLE, marginTop: 12 }} noValidate>
      <SelectField label="Was ist zu tun?" value={draft.task} options={options} onChange={(task) => onChange({ task })} />
      {draft.task === "custom" && (
        <TextField label="Beschreibung" value={draft.taskLabel} onChange={(taskLabel) => onChange({ taskLabel })} />
      )}
      <div style={{ ...ROW_STYLE, alignItems: "flex-end" }}>
        <TextField label="Alle" numeric value={draft.value} onChange={(value) => onChange({ value })} style={{ flex: "1 1 120px" }} />
        <SelectField
          label="Einheit"
          value={draft.basis}
          options={[
            ["km", "km"],
            ["days", "Tage"],
          ]}
          onChange={(basis) => onChange({ basis: basis as IntervalBasis })}
          style={{ flex: "1 1 120px" }}
        />
      </div>
      <ErrorList errors={errors} />
      <FormActions submitLabel="Speichern" isPending={isPending} onCancel={onDone}>
        {interval && (
          <button type="button" onClick={onRemove} disabled={isPending} style={DANGER_BUTTON_STYLE}>
            Löschen
          </button>
        )}
      </FormActions>
    </form>
  );
}

interface PostponeFormProps {
  view: IntervalView;
  todayISO: string;
  onDirty: (isDirty: boolean) => void;
  onDone: () => void;
}

function PostponeForm({ view, todayISO, onDirty, onDone }: PostponeFormProps) {
  const { interval, usage, postponed } = view;
  const [input, setInput] = useState("");
  const { update } = useOwnIntervals();
  const { isPending, errors, submit } = useSubmit();
  const isKm = interval.basis === "km";
  const shift = (by: { addKm?: number; addDays?: number; until?: string }) => {
    const patch = postponePatch(interval, usage, by, todayISO, new Date().toISOString());
    const problem = isKm ? "Bitte gib eine Zahl ab 1 an." : "Bitte wähl einen Tag, der nach der jetzigen Fälligkeit liegt.";
    void submit(patch ? [] : [problem], () => update(interval.id, patch!), onDone);
  };
  const undo = () =>
    void submit([], () => update(interval.id, { postponedAt: null, postponedUntil: null, postponedExtraKm: null }), onDone);
  const quick: Array<[string, { addKm?: number; addDays?: number }]> = isKm
    ? [
        ["+50 km", { addKm: 50 }],
        ["+100 km", { addKm: 100 }],
      ]
    : [
        ["+1 Woche", { addDays: 7 }],
        ["+1 Monat", { addDays: 30 }],
      ];

  return (
    <form
      style={{ ...STACK_STYLE, marginTop: 12 }}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        shift(isKm ? { addKm: parseNumber(input) ?? 0 } : { until: input });
      }}
    >
      <p style={{ ...META_STYLE, margin: 0 }}>Gilt einmal, bis zum nächsten Service.</p>
      <div style={ROW_STYLE}>
        {quick.map(([label, by]) => (
          <button key={label} type="button" disabled={isPending} style={GHOST_BUTTON_STYLE} onClick={() => shift(by)}>
            {label}
          </button>
        ))}
        {postponed && (
          <button type="button" disabled={isPending} style={GHOST_BUTTON_STYLE} onClick={undo}>
            Verschiebung aufheben
          </button>
        )}
      </div>
      <TextField
        label={isKm ? "Oder um so viele km" : "Oder bis zum"}
        type={isKm ? "text" : "date"}
        numeric={isKm}
        value={input}
        onChange={(value) => {
          setInput(value);
          onDirty(true);
        }}
      />
      <ErrorList errors={errors} />
      <FormActions submitLabel="Verschieben" isPending={isPending} onCancel={onDone} />
    </form>
  );
}

interface IntervalEditorProps {
  view: EquipmentItemView;
  todayISO: string;
  onClose: () => void;
}

/** Wartungsplan eines Teils: ändern, verschieben, ergänzen. */
export function IntervalEditor({ view, todayISO, onClose }: IntervalEditorProps) {
  const [open, setOpen] = useState<Open>(null);
  const [isDirty, setIsDirty] = useState(false);
  const { item, intervals } = view;
  const show = (next: Open) => {
    if (isDirty && !window.confirm("Deine Eingaben sind noch nicht gespeichert. Trotzdem weiter?")) return;
    setIsDirty(false);
    setOpen(next);
  };
  const onDone = () => {
    setIsDirty(false);
    setOpen(null);
  };
  const form = { onDirty: setIsDirty, onDone };

  return (
    <EquipmentDialog title={`Wartungsplan: ${item.name}`} isDirty={isDirty} onClose={onClose}>
      {() => (
        <div style={STACK_STYLE}>
          {intervals.length === 0 && <p style={TEXT_STYLE}>Noch keine Erinnerung für dieses Teil.</p>}
          {intervals.map((row) => {
            const { interval, postponed, result } = row;
            const mode = open && open.mode !== "add" && open.id === interval.id ? open.mode : null;
            return (
              <section key={interval.id} aria-label={intervalTitle(interval)} style={BOX_STYLE}>
                <div style={{ ...ROW_STYLE, justifyContent: "space-between" }}>
                  <div>
                    <div style={{ ...TEXT_STYLE, color: "var(--ink)" }}>{intervalTitle(interval)}</div>
                    <div style={META_STYLE}>
                      {remainingText(result)}
                      {postponed && ` · ${postponedText(interval)}`}
                    </div>
                  </div>
                  <div style={ROW_STYLE}>
                    {result.status !== "unknown" && (
                      <button type="button" style={GHOST_BUTTON_STYLE} onClick={() => show({ mode: "postpone", id: interval.id })}>
                        Verschieben
                      </button>
                    )}
                    <button type="button" style={GHOST_BUTTON_STYLE} onClick={() => show({ mode: "edit", id: interval.id })}>
                      Ändern
                    </button>
                  </div>
                </div>
                {mode === "edit" && <IntervalForm item={item} interval={interval} {...form} />}
                {mode === "postpone" && <PostponeForm view={row} todayISO={todayISO} {...form} />}
              </section>
            );
          })}
          {open?.mode === "add" ? (
            <section aria-label="Neue Erinnerung" style={BOX_STYLE}>
              <IntervalForm item={item} interval={null} {...form} />
            </section>
          ) : (
            <button type="button" style={{ ...GHOST_BUTTON_STYLE, alignSelf: "flex-start" }} onClick={() => show({ mode: "add" })}>
              Erinnerung hinzufügen
            </button>
          )}
        </div>
      )}
    </EquipmentDialog>
  );
}
