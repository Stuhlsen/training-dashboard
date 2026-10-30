/* ============================================================
   FEATURES/LEGAL/IMPRESSUMPAGE.TSX — Impressum (Fahrplan 42, E4). Text aus
   dem Datenschutz-Generator.de (kostenlos, 2026-10-30); Anschrift kommt über
   V3 aus der Laufzeit-Konfig. Zweiter schneller Kontaktweg (§ 5 DDG) ist das
   Kontaktformular — bewusst keine Telefonnummer. Der Pflicht-Link zum
   Generator muss bleiben.
   ============================================================ */

import { Link } from "react-router-dom";
import { ImprintBlock } from "./ImprintBlock";
import { LegalPage } from "./LegalPage";

export function ImpressumPage() {
  return (
    <LegalPage title="Impressum">
      <h2>Diensteanbieter</h2>
      <ImprintBlock />

      <h2>Kontaktmöglichkeiten</h2>
      <p>
        Sie erreichen uns per E-Mail (siehe oben) oder über das <Link to="/kontakt">Kontaktformular</Link>.
      </p>

      <h2>Datenschutz</h2>
      <p>
        Wie wir mit Ihren Daten umgehen, steht in der <Link to="/datenschutz">Datenschutzerklärung</Link>.
      </p>

      <p className="legal-seal">
        <a
          href="https://datenschutz-generator.de/"
          title="Rechtstext von Dr. Schwenke - für weitere Informationen bitte anklicken."
          target="_blank"
          rel="noopener noreferrer nofollow"
        >
          Erstellt mit kostenlosem Datenschutz-Generator.de von Dr. Thomas Schwenke
        </a>
      </p>
    </LegalPage>
  );
}
