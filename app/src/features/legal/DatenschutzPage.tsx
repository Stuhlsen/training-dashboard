/* ============================================================
   FEATURES/LEGAL/DATENSCHUTZPAGE.TSX — Datenschutzerklärung (Fahrplan 42, E4).
   Öffentlich unter /datenschutz, ohne Login. Aufbau: Generator-Text
   (privacy-generator-sections.tsx) + eigene Abschnitte für das, was der
   kostenlose Generator nicht kennt (privacy-own-sections.tsx). Der Verant-
   wortliche kommt über V3 aus der Laufzeit-Konfig.
   Keine Rechtsberatung — Anwaltsprüfung steht vor Idee G aus.
   ============================================================ */

import { Link } from "react-router-dom";
import { ImprintBlock } from "./ImprintBlock";
import { LegalPage } from "./LegalPage";
import {
  PrivacyBasisSections,
  PrivacyClosingSections,
  PrivacyHostingSection,
  PrivacyIntroSections,
  PrivacyOverviewSection,
} from "./privacy-generator-sections";
import {
  PrivacyAccountSections,
  PrivacyHealthSection,
  PrivacyServicesSections,
  PrivacyStorageSections,
} from "./privacy-own-sections";

/** Anheben, sobald sich Text oder Datenfluss ändern. */
const PRIVACY_STAND = "30. Oktober 2026";

const TOC: Array<[id: string, label: string]> = [
  ["praeambel", "Präambel"],
  ["verantwortlicher", "Verantwortlicher"],
  ["uebersicht", "Übersicht der Verarbeitungen"],
  ["rechtsgrundlagen", "Maßgebliche Rechtsgrundlagen"],
  ["sicherheit", "Sicherheitsmaßnahmen"],
  ["uebermittlung", "Übermittlung von Daten"],
  ["drittlaender", "Internationale Datentransfers"],
  ["speicherung", "Datenspeicherung und Löschung"],
  ["rechte", "Rechte der betroffenen Personen"],
  ["hosting", "Webhosting"],
  ["gesundheitsdaten", "Trainings- und Gesundheitsdaten"],
  ["intervals", "intervals.icu"],
  ["wahoo", "Wahoo"],
  ["openmeteo", "Open-Meteo"],
  ["speicher", "Cookies und lokaler Speicher"],
  ["cookiebot", "Cookiebot"],
  ["konto", "Nutzerkonto"],
  ["kontakt", "Kontakt"],
  ["feedback", "Feedback-Pinnwand"],
  ["warteliste", "Warteliste"],
  ["aenderung", "Änderung und Aufsichtsbehörde"],
  ["begriffe", "Begriffsdefinitionen"],
];

export function DatenschutzPage() {
  return (
    <LegalPage title="Datenschutzerklärung">
      <p className="legal-stand">Stand: {PRIVACY_STAND}</p>
      <h2>Inhaltsübersicht</h2>
      <ul className="legal-toc">
        {TOC.map(([id, label]) => (
          <li key={id}>
            <a href={`#${id}`}>{label}</a>
          </li>
        ))}
      </ul>

      <PrivacyIntroSections />

      <section id="verantwortlicher">
        <h2>Verantwortlicher</h2>
        <ImprintBlock />
        <p>
          Impressum: <Link to="/impressum">Impressum</Link> · Kontakt: <Link to="/kontakt">Kontaktformular</Link>
        </p>
      </section>

      <PrivacyOverviewSection />
      <PrivacyBasisSections />
      <PrivacyHostingSection />
      <PrivacyHealthSection />
      <PrivacyServicesSections />
      <PrivacyStorageSections />
      <PrivacyAccountSections />
      <PrivacyClosingSections />
    </LegalPage>
  );
}
