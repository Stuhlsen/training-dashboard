import { useMemo, useState, type FormEvent } from "react";
import { useEquipmentSetup } from "../../api/hooks/useEquipmentCare";
import type { BikeType, Equipment } from "../../api/supabase/equipment";
import { recordedKmOn } from "../../core/equipment-overview.js";
import type { Ride } from "../../types.js";
import { EquipmentDialog } from "./EquipmentDialog";
import { BOX_STYLE, disabledStyle, GHOST_BUTTON_STYLE, META_STYLE, PRIMARY_BUTTON_STYLE, ROW_STYLE, STACK_STYLE, TEXT_STYLE } from "./equipment-styles";
import { BIKE_TYPE_LABELS, PART_LABELS } from "./equipment-tasks";
import {
  buildBikeSetup,
  emptyWizard,
  partChoices,
  planPreview,
  wizardErrors,
  wizardFromBike,
  type PartPick,
  type WizardState,
} from "./equipment-view-model";
import { ChoiceField, ErrorList, SelectField, TextField } from "./form-fields";
import { useSubmit } from "./useSubmit";

const STEP_TITLES = ["Dein Rad", "Drei Fragen", "Teile", "Wartungsplan"];
/** Hat das Rad schon Teile, geht es nur noch um die Angaben zum Rad. */
const STEPS_WITH_PARTS = 2;

interface StepProps {
  state: WizardState;
  todayISO: string;
  onChange: (patch: Partial<WizardState>) => void;
}

function BikeStep({ state, todayISO, onChange, isExisting }: StepProps & { isExisting: boolean }) {
  return (
    <>
      <TextField label="Name" value={state.name} onChange={(name) => onChange({ name })} />
      <SelectField
        label="Typ"
        value={state.bikeType}
        options={Object.entries(BIKE_TYPE_LABELS)}
        onChange={(value) => onChange({ bikeType: value as BikeType })}
      />
      <TextField
        label="Gekauft am"
        type="date"
        max={todayISO}
        value={state.purchasedOn}
        onChange={(purchasedOn) => onChange({ purchasedOn })}
        hint="Ungefähr reicht. Fahrten davor zählen nicht zu diesem Rad."
      />
      <TextField
        label="km-Stand heute (freiwillig)"
        numeric
        value={state.odometer}
        onChange={(odometer) => onChange({ odometer })}
        hint={
          isExisting
            ? "Leer lassen, wenn sich nichts ändert. Fahrten, die das Dashboard kennt, ziehen wir ab."
            : "Was der Tacho insgesamt zeigt. Fahrten, die das Dashboard kennt, ziehen wir ab."
        }
      />
      <TextField label="Kurbellänge in mm (freiwillig)" numeric value={state.crank} onChange={(crank) => onChange({ crank })} />
      <TextField label="Notizen (freiwillig)" value={state.notes} onChange={(notes) => onChange({ notes })} />
    </>
  );
}

function SetupStep({ state, onChange }: Omit<StepProps, "todayISO">) {
  return (
    <>
      <ChoiceField
        label="Wie pflegst du die Kette?"
        value={state.chainCare}
        options={[
          ["wax", "Wachs"],
          ["oil", "Öl"],
        ]}
        onChange={(chainCare) => onChange({ chainCare })}
      />
      <ChoiceField
        label="Was ist in den Reifen?"
        value={state.tireSetup}
        options={[
          ["tubeless", "Dichtmilch (tubeless)"],
          ["tube", "Schlauch"],
        ]}
        onChange={(tireSetup) => onChange({ tireSetup })}
      />
      <ChoiceField
        label="Wie schaltet das Rad?"
        value={state.shifting}
        options={[
          ["mechanical", "Mit Zug (mechanisch)"],
          ["electronic", "Elektronisch"],
        ]}
        onChange={(shifting) => onChange({ shifting })}
      />
    </>
  );
}

function PartsStep({ state, todayISO, onChange }: StepProps) {
  const choices = partChoices(state);
  const pick = (partType: string, patch: PartPick) =>
    onChange({ picks: { ...state.picks, [partType]: { ...state.picks[partType], ...patch } } });
  const list = (extra: boolean) =>
    choices
      .filter((choice) => choice.extra === extra)
      .map((choice) => (
        <PartChoice key={choice.partType} {...choice} minISO={state.purchasedOn} todayISO={todayISO} onPick={pick} />
      ));
  return (
    <>
      <p style={TEXT_STYLE}>
        Diese Teile behalten wir im Blick. Alles gilt als seit dem Kauf verbaut. Schon mal getauscht? Dann trag das Datum ein.
      </p>
      <div>{list(false)}</div>
      <details>
        <summary style={{ ...TEXT_STYLE, cursor: "pointer" }}>Lager, Fett &amp; Schrauben</summary>
        {list(true)}
      </details>
    </>
  );
}

interface PartChoiceProps {
  partType: string;
  selected: boolean;
  installedOn: string | null;
  minISO: string;
  todayISO: string;
  onPick: (partType: string, patch: PartPick) => void;
}

function PartChoice({ partType, selected, installedOn, minISO, todayISO, onPick }: PartChoiceProps) {
  const label = PART_LABELS[partType];
  return (
    <div style={{ ...ROW_STYLE, justifyContent: "space-between", minHeight: 40, borderBottom: "1px solid var(--hair)" }}>
      <label style={{ ...TEXT_STYLE, color: "var(--ink)" }}>
        <input type="checkbox" checked={selected} onChange={(event) => onPick(partType, { selected: event.target.checked })} />{" "}
        {label}
      </label>
      {selected && (
        <span style={{ ...ROW_STYLE, ...META_STYLE }}>
          <label>
            <input
              type="checkbox"
              checked={installedOn === null}
              onChange={(event) => onPick(partType, { installedOn: event.target.checked ? null : "" })}
            />{" "}
            seit Kauf verbaut
          </label>
          {installedOn !== null && (
            <input
              type="date"
              aria-label={`${label}: getauscht am`}
              min={minISO}
              max={todayISO}
              value={installedOn}
              onChange={(event) => onPick(partType, { installedOn: event.target.value })}
            />
          )}
        </span>
      )}
    </div>
  );
}

function PlanStep({ state }: { state: WizardState }) {
  const plan = planPreview(state);
  return (
    <>
      <p style={TEXT_STYLE}>
        So oft erinnern wir dich. Das sind Richtwerte, du kannst später jeden einzelnen ändern.
      </p>
      {plan.some(({ partType }) => partType === "chain") && (
        <p style={{ ...TEXT_STYLE, ...BOX_STYLE }}>
          Deine erste Aufgabe: <strong>Kette messen</strong>. Eine Kettenlehre zeigt genauer als jede km-Zahl, ob sie noch gut ist.
        </p>
      )}
      <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {plan.map(({ partType, lines }) => (
          <li key={partType} style={{ padding: "8px 0", borderBottom: "1px solid var(--hair)" }}>
            <div style={{ ...TEXT_STYLE, color: "var(--ink)" }}>{PART_LABELS[partType]}</div>
            <div style={META_STYLE}>{lines.join(" · ") || "ohne feste Erinnerung"}</div>
          </li>
        ))}
      </ul>
    </>
  );
}

interface BikeWizardProps {
  /** null = neues Rad. Ohne Teile wird es eingerichtet, mit Teilen nur geändert. */
  bike: Equipment | null;
  equipment: Equipment[];
  rides: Ride[] | null;
  /** Von Hand zugeordnete Fahrten. */
  overrides: Record<string, string>;
  todayISO: string;
  onClose: () => void;
}

export function BikeWizard({ bike, equipment, rides, overrides, todayISO, onClose }: BikeWizardProps) {
  // Einmal beim Öffnen festhalten: Beim Speichern lädt die Liste neu, die
  // Schritte dürfen dann nicht springen.
  const [withParts] = useState(() => !bike || !equipment.some((item) => item.parentId === bike.id));
  const [initial] = useState(() => (bike ? wizardFromBike(bike) : emptyWizard()));
  const [state, setState] = useState(initial);
  const [step, setStep] = useState(0);
  const { isPending, errors, setErrors, submit } = useSubmit();
  const { save } = useEquipmentSetup();

  const isDefault = !equipment.some((item) => item.kind === "bike" && item.isDefault && item.id !== bike?.id);
  const recordedKm = useMemo(
    () =>
      recordedKmOn(
        { id: bike?.id ?? "neu", kind: "bike", isDefault, installedAt: state.purchasedOn || null },
        equipment,
        rides,
        overrides,
      ),
    [bike?.id, isDefault, state.purchasedOn, equipment, rides, overrides],
  );

  const lastStep = (withParts ? STEP_TITLES.length : STEPS_WITH_PARTS) - 1;
  const onChange = (patch: Partial<WizardState>) => setState((current) => ({ ...current, ...patch }));
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const problems = wizardErrors(state, step, todayISO, recordedKm);
    if (step === lastStep) {
      void submit(problems, () => save(buildBikeSetup(state, { bike, isDefault, recordedKm, withParts, equipment })), onClose);
      return;
    }
    setErrors(problems);
    if (problems.length === 0) setStep(step + 1);
  };

  const title = !bike ? "Rad anlegen" : withParts ? "Rad einrichten" : "Rad ändern";
  const props = { state, todayISO, onChange };
  return (
    <EquipmentDialog title={title} isDirty={state !== initial} onClose={onClose}>
      {(requestClose) => (
        <form onSubmit={onSubmit} style={STACK_STYLE} noValidate>
          <div style={META_STYLE}>
            Schritt {step + 1} von {lastStep + 1}: {STEP_TITLES[step]}
          </div>
          {step === 0 && <BikeStep {...props} isExisting={!!bike} />}
          {step === 1 && <SetupStep {...props} />}
          {step === 1 && !withParts && (
            <p style={META_STYLE}>Pläne, die du schon hast, bleiben so. Du änderst sie direkt am Teil.</p>
          )}
          {step === 2 && <PartsStep {...props} />}
          {step === 3 && <PlanStep state={state} />}
          <ErrorList errors={errors} />
          <div style={{ ...ROW_STYLE, justifyContent: "flex-end" }}>
            <button
              type="button"
              onClick={() => {
                setErrors([]);
                if (step === 0) requestClose();
                else setStep(step - 1);
              }}
              style={GHOST_BUTTON_STYLE}
            >
              {step === 0 ? "Abbrechen" : "Zurück"}
            </button>
            <button type="submit" disabled={isPending} style={{ ...PRIMARY_BUTTON_STYLE, ...disabledStyle(isPending) }}>
              {isPending ? "Speichert …" : step === lastStep ? "Speichern" : "Weiter"}
            </button>
          </div>
        </form>
      )}
    </EquipmentDialog>
  );
}
