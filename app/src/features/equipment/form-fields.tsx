import { useId, type CSSProperties, type ReactNode } from "react";
import { ERROR_STYLE, INPUT_STYLE, LABEL_STYLE } from "../settings/section-styles";
import { disabledStyle, GHOST_BUTTON_STYLE, META_STYLE, PRIMARY_BUTTON_STYLE, ROW_STYLE } from "./equipment-styles";

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "date";
  hint?: string;
  max?: string;
  /** Zahlenfeld: Text mit Zifferntastatur, damit auch ein Komma geht. */
  numeric?: boolean;
  style?: CSSProperties;
}

export function TextField({ label, value, onChange, type = "text", hint, max, numeric, style }: TextFieldProps) {
  const id = useId();
  return (
    <div style={style}>
      <label htmlFor={id} style={LABEL_STYLE}>
        {label}
      </label>
      <input
        id={id}
        type={type}
        value={value}
        max={max}
        maxLength={type === "text" ? 200 : undefined}
        inputMode={numeric ? "decimal" : undefined}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(event) => onChange(event.target.value)}
        style={INPUT_STYLE}
      />
      {hint && (
        <p id={`${id}-hint`} style={{ ...META_STYLE, margin: "4px 0 0" }}>
          {hint}
        </p>
      )}
    </div>
  );
}

interface SelectFieldProps {
  label: string;
  value: string;
  options: Array<[value: string, label: string]>;
  onChange: (value: string) => void;
  style?: CSSProperties;
}

export function SelectField({ label, value, options, onChange, style }: SelectFieldProps) {
  const id = useId();
  return (
    <div style={style}>
      <label htmlFor={id} style={LABEL_STYLE}>
        {label}
      </label>
      <select id={id} value={value} onChange={(event) => onChange(event.target.value)} style={INPUT_STYLE}>
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </div>
  );
}

interface ChoiceFieldProps<T extends string> {
  label: string;
  value: T | null;
  options: Array<[value: T, label: string]>;
  onChange: (value: T) => void;
}

/** Eine Frage mit wenigen Antworten zum Antippen. */
export function ChoiceField<T extends string>({ label, value, options, onChange }: ChoiceFieldProps<T>) {
  const name = useId();
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
      <legend style={{ ...LABEL_STYLE, padding: 0 }}>{label}</legend>
      <div style={ROW_STYLE}>
        {options.map(([key, text]) => (
          <label
            key={key}
            style={{
              ...GHOST_BUTTON_STYLE,
              background: value === key ? "rgba(255,255,255,.14)" : "transparent",
              color: value === key ? "var(--ink)" : "var(--ink-2)",
            }}
          >
            <input type="radio" name={name} checked={value === key} onChange={() => onChange(key)} /> {text}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

interface ChipsFieldProps {
  label: string;
  values: string[];
  options: Array<[value: string, label: string]>;
  onChange: (values: string[]) => void;
}

/** Mehreres zum Antippen. */
export function ChipsField({ label, values, options, onChange }: ChipsFieldProps) {
  return (
    <fieldset style={{ border: "none", margin: 0, padding: 0 }}>
      <legend style={{ ...LABEL_STYLE, padding: 0 }}>{label}</legend>
      <div style={ROW_STYLE}>
        {options.map(([key, text]) => {
          const isOn = values.includes(key);
          return (
            <label
              key={key}
              style={{
                ...GHOST_BUTTON_STYLE,
                background: isOn ? "rgba(255,255,255,.14)" : "transparent",
                color: isOn ? "var(--ink)" : "var(--ink-2)",
              }}
            >
              <input
                type="checkbox"
                checked={isOn}
                onChange={() => onChange(isOn ? values.filter((value) => value !== key) : [...values, key])}
              />{" "}
              {text}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

export function ErrorList({ errors }: { errors: string[] }) {
  return (
    <div role="alert" style={{ ...ERROR_STYLE, fontSize: ".74rem", lineHeight: 1.5 }}>
      {errors.map((text) => (
        <div key={text}>{text}</div>
      ))}
    </div>
  );
}

interface FormActionsProps {
  submitLabel: string;
  isPending: boolean;
  onCancel: () => void;
  /** Zusätzliche Knöpfe links, z. B. „Entfernen". */
  children?: ReactNode;
}

export function FormActions({ submitLabel, isPending, onCancel, children }: FormActionsProps) {
  return (
    <div style={{ ...ROW_STYLE, justifyContent: "flex-end" }}>
      {children && <div style={{ marginRight: "auto" }}>{children}</div>}
      <button type="button" onClick={onCancel} style={GHOST_BUTTON_STYLE}>
        Abbrechen
      </button>
      <button type="submit" disabled={isPending} style={{ ...PRIMARY_BUTTON_STYLE, ...disabledStyle(isPending) }}>
        {isPending ? "Speichert …" : submitLabel}
      </button>
    </div>
  );
}
