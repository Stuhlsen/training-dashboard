import { useImprint } from "../../hooks/useImprint";
import "./legal.css";

const FIELD_LABELS: Record<string, string> = {
  name: "Name",
  street: "Straße",
  city: "PLZ und Ort",
  email: "E-Mail-Adresse",
};

/** Anschrift des Betreibers aus der Laufzeit-Konfig (V3). Fehlen Angaben,
 *  steht das sichtbar da — nie still eine leere Zeile. */
export function ImprintBlock() {
  const { values, missing, complete } = useImprint();
  return (
    <>
      {!complete && (
        <p role="alert" className="legal-missing">
          Angaben fehlen – Betreiber informieren. Es fehlt: {missing.map((f) => FIELD_LABELS[f] ?? f).join(", ")}.
        </p>
      )}
      <p>
        {values.name}
        {values.name && <br />}
        {values.street}
        {values.street && <br />}
        {values.city}
        {values.city && ", Deutschland"}
      </p>
      <p>E-Mail-Adresse: {values.email && <a href={`mailto:${values.email}`}>{values.email}</a>}</p>
    </>
  );
}
