/* ============================================================
   FEATURES/LEGAL/PRIVACY-GENERATOR-SECTIONS.TSX — Textbausteine der
   Datenschutzerklärung aus dem kostenlosen Datenschutz-Generator.de
   (Dr. Thomas Schwenke, Stand 2026-10-30). Inhaltlich unverändert bis auf:
   Kürzung der Aufzählungen auf das, was hier zutrifft, und die
   Ergänzungen, die der Generator nicht abdeckt (Art. 9, Drittdienste —
   die stehen in privacy-own-sections.tsx). Keine Rechtsberatung; die
   Anwaltsprüfung steht vor Idee G aus (Fahrplan 42).
   ============================================================ */

import { Link } from "react-router-dom";

export function PrivacyIntroSections() {
  return (
    <>
      <section id="praeambel">
        <h2>Präambel</h2>
        <p>
          Mit der folgenden Datenschutzerklärung möchten wir Sie darüber aufklären, welche Arten Ihrer
          personenbezogenen Daten (nachfolgend auch kurz als „Daten“ bezeichnet) wir zu welchen Zwecken und in
          welchem Umfang verarbeiten. Die Datenschutzerklärung gilt für alle von uns durchgeführten
          Verarbeitungen personenbezogener Daten, sowohl im Rahmen der Erbringung unserer Leistungen als auch
          insbesondere auf unseren Webseiten (nachfolgend zusammenfassend bezeichnet als „Onlineangebot“).
        </p>
        <p>Die verwendeten Begriffe sind nicht geschlechtsspezifisch.</p>
      </section>
    </>
  );
}

export function PrivacyOverviewSection() {
  return (
    <section id="uebersicht">
      <h2>Übersicht der Verarbeitungen</h2>
      <p>
        Die nachfolgende Übersicht fasst die Arten der verarbeiteten Daten und die Zwecke ihrer Verarbeitung
        zusammen und verweist auf die betroffenen Personen.
      </p>
      <h3>Arten der verarbeiteten Daten</h3>
      <ul>
        <li>Bestandsdaten (z. B. Pseudonym, Profilangaben).</li>
        <li>Kontaktdaten (z. B. E-Mail-Adresse).</li>
        <li>Inhaltsdaten (z. B. Nachrichten, Pinnwand-Beiträge, Trainingspläne, Notizen).</li>
        <li>Trainings- und Gesundheitsdaten (z. B. Leistung, Puls, Herzfrequenzvariabilität, Schlaf, Befinden).</li>
        <li>Grober Standort (auf etwa 1,1 km gerundet, nur für die Wettervorhersage).</li>
        <li>Zugangsdaten zu Drittdiensten (intervals.icu-Schlüssel, Wahoo-Token).</li>
        <li>Nutzungsdaten, Meta-, Kommunikations- und Verfahrensdaten sowie Protokolldaten (z. B. IP-Adresse, Zeitangaben).</li>
      </ul>
      <h3>Kategorien betroffener Personen</h3>
      <ul>
        <li>Nutzer des Dashboards, Wartelisten-Eingetragene, Kommunikationspartner.</li>
      </ul>
      <h3>Zwecke der Verarbeitung</h3>
      <ul>
        <li>Erbringung vertraglicher Leistungen und Erfüllung vertraglicher Pflichten (Dashboard, Auswertung, Planung).</li>
        <li>Kommunikation, Feedback, Organisations- und Verwaltungsverfahren.</li>
        <li>Benachrichtigung über den Start der Anmeldung (Warteliste).</li>
        <li>Sicherheitsmaßnahmen, Bereitstellung des Onlineangebotes, informationstechnische Infrastruktur.</li>
      </ul>
    </section>
  );
}

export function PrivacyBasisSections() {
  return (
    <>
      <section id="rechtsgrundlagen">
        <h2>Maßgebliche Rechtsgrundlagen</h2>
        <p>
          <strong>Maßgebliche Rechtsgrundlagen nach der DSGVO:</strong> Im Folgenden erhalten Sie eine Übersicht
          der Rechtsgrundlagen der DSGVO, auf deren Basis wir personenbezogene Daten verarbeiten. Bitte nehmen
          Sie zur Kenntnis, dass neben den Regelungen der DSGVO nationale Datenschutzvorgaben in Ihrem bzw.
          unserem Wohn- oder Sitzland gelten können. Sollten ferner im Einzelfall speziellere Rechtsgrundlagen
          maßgeblich sein, teilen wir Ihnen diese in der Datenschutzerklärung mit.
        </p>
        <ul>
          <li>
            <strong>Einwilligung (Art. 6 Abs. 1 S. 1 lit. a) DSGVO)</strong> – Die betroffene Person hat ihre
            Einwilligung in die Verarbeitung der sie betreffenden personenbezogenen Daten für einen spezifischen
            Zweck oder mehrere bestimmte Zwecke gegeben.
          </li>
          <li>
            <strong>Ausdrückliche Einwilligung in die Verarbeitung von Gesundheitsdaten (Art. 9 Abs. 2 lit. a)
            DSGVO)</strong> – siehe Abschnitt „Trainings- und Gesundheitsdaten“.
          </li>
          <li>
            <strong>Vertragserfüllung und vorvertragliche Anfragen (Art. 6 Abs. 1 S. 1 lit. b) DSGVO)</strong> –
            Die Verarbeitung ist für die Erfüllung eines Vertrags, dessen Vertragspartei die betroffene Person
            ist, oder zur Durchführung vorvertraglicher Maßnahmen erforderlich, die auf Anfrage der betroffenen
            Person erfolgen.
          </li>
          <li>
            <strong>Berechtigte Interessen (Art. 6 Abs. 1 S. 1 lit. f) DSGVO)</strong> – die Verarbeitung ist zur
            Wahrung der berechtigten Interessen des Verantwortlichen oder eines Dritten notwendig,
            vorausgesetzt, dass die Interessen, Grundrechte und Grundfreiheiten der betroffenen Person, die den
            Schutz personenbezogener Daten verlangen, nicht überwiegen.
          </li>
          <li>
            <strong>Speichern und Auslesen von Informationen im Endgerät (§ 25 Abs. 2 Nr. 2 TDDDG)</strong> –
            soweit dies unbedingt erforderlich ist, um einen ausdrücklich gewünschten Dienst bereitzustellen.
          </li>
        </ul>
        <p>
          <strong>Nationale Datenschutzregelungen in Deutschland:</strong> Zusätzlich zu den Datenschutzregelungen
          der DSGVO gelten nationale Regelungen zum Datenschutz in Deutschland. Hierzu gehört insbesondere das
          Bundesdatenschutzgesetz (BDSG). Das BDSG enthält insbesondere Spezialregelungen zum Recht auf Auskunft,
          zum Recht auf Löschung, zum Widerspruchsrecht, zur Verarbeitung besonderer Kategorien personenbezogener
          Daten, zur Verarbeitung für andere Zwecke und zur Übermittlung sowie automatisierten Entscheidungsfindung
          im Einzelfall einschließlich Profiling. Ferner können Landesdatenschutzgesetze der einzelnen
          Bundesländer zur Anwendung gelangen.
        </p>
      </section>

      <section id="sicherheit">
        <h2>Sicherheitsmaßnahmen</h2>
        <p>
          Wir treffen nach Maßgabe der gesetzlichen Vorgaben unter Berücksichtigung des Stands der Technik, der
          Implementierungskosten und der Art, des Umfangs, der Umstände und der Zwecke der Verarbeitung sowie der
          unterschiedlichen Eintrittswahrscheinlichkeiten und des Ausmaßes der Bedrohung der Rechte und Freiheiten
          natürlicher Personen geeignete technische und organisatorische Maßnahmen, um ein dem Risiko angemessenes
          Schutzniveau zu gewährleisten.
        </p>
        <p>
          Zu den Maßnahmen gehören insbesondere die Sicherung der Vertraulichkeit, Integrität und Verfügbarkeit von
          Daten durch Kontrolle des physischen und elektronischen Zugangs zu den Daten als auch des sie
          betreffenden Zugriffs, der Eingabe, der Weitergabe, der Sicherung der Verfügbarkeit und ihrer Trennung.
          Des Weiteren haben wir Verfahren eingerichtet, die eine Wahrnehmung von Betroffenenrechten, die Löschung
          von Daten und Reaktionen auf die Gefährdung der Daten gewährleisten. Ferner berücksichtigen wir den
          Schutz personenbezogener Daten bereits bei der Entwicklung bzw. Auswahl von Hardware, Software sowie
          Verfahren entsprechend dem Prinzip des Datenschutzes, durch Technikgestaltung und durch
          datenschutzfreundliche Voreinstellungen.
        </p>
        <p>
          Sicherung von Online-Verbindungen durch TLS-/SSL-Verschlüsselungstechnologie (HTTPS): Um die Daten der
          Nutzer, die über unsere Online-Dienste übertragen werden, vor unerlaubten Zugriffen zu schützen, setzen
          wir auf die TLS-/SSL-Verschlüsselungstechnologie. Wenn eine Website durch ein SSL-/TLS-Zertifikat
          gesichert ist, wird dies durch die Anzeige von HTTPS in der URL signalisiert.
        </p>
      </section>

      <section id="uebermittlung">
        <h2>Übermittlung von personenbezogenen Daten</h2>
        <p>
          Im Rahmen unserer Verarbeitung von personenbezogenen Daten kommt es vor, dass diese an andere Stellen,
          Unternehmen, rechtlich selbstständige Organisationseinheiten oder Personen übermittelt beziehungsweise
          ihnen gegenüber offengelegt werden. Zu den Empfängern dieser Daten können z. B. mit IT-Aufgaben
          beauftragte Dienstleister gehören oder Anbieter von Diensten und Inhalten, die in eine Website
          eingebunden sind. In solchen Fällen beachten wir die gesetzlichen Vorgaben und schließen insbesondere
          entsprechende Verträge bzw. Vereinbarungen, die dem Schutz Ihrer Daten dienen, mit den Empfängern Ihrer
          Daten ab. Welche Empfänger es konkret gibt, steht bei den einzelnen Diensten weiter unten.
        </p>
      </section>

      <section id="drittlaender">
        <h2>Internationale Datentransfers</h2>
        <p>
          Datenverarbeitung in Drittländern: Sofern wir Daten in ein Drittland (d. h. außerhalb der Europäischen
          Union (EU) oder des Europäischen Wirtschaftsraums (EWR)) übermitteln oder dies im Rahmen der Nutzung von
          Diensten Dritter oder der Offenlegung bzw. Übermittlung von Daten an andere Personen, Stellen oder
          Unternehmen geschieht (was erkennbar wird anhand der Postadresse des jeweiligen Anbieters oder wenn in
          der Datenschutzerklärung ausdrücklich auf den Datentransfer in Drittländer hingewiesen wird), erfolgt
          dies stets im Einklang mit den gesetzlichen Vorgaben.
        </p>
        <p>
          Für Datenübermittlungen in die USA stützen wir uns vorrangig auf das Data Privacy Framework (DPF),
          welches durch einen Angemessenheitsbeschluss der EU-Kommission vom 10.07.2023 als sicherer Rechtsrahmen
          anerkannt wurde. Zusätzlich können Standardvertragsklauseln vorliegen, die den Vorgaben der
          EU-Kommission entsprechen. Weitere Informationen zum DPF und eine Liste der zertifizierten Unternehmen
          finden Sie auf der Website des US-Handelsministeriums unter{" "}
          <a href="https://www.dataprivacyframework.gov/" target="_blank" rel="noopener noreferrer">
            https://www.dataprivacyframework.gov/
          </a>{" "}
          (in englischer Sprache).
        </p>
        <p>
          Für Datenübermittlungen in andere Drittländer gelten entsprechende Sicherheitsmaßnahmen, insbesondere
          Standardvertragsklauseln, ausdrückliche Einwilligungen oder gesetzlich erforderliche Übermittlungen.
          Informationen zu Drittlandtransfers und geltenden Angemessenheitsbeschlüssen können Sie dem
          Informationsangebot der EU-Kommission entnehmen:{" "}
          <a
            href="https://commission.europa.eu/law/law-topic/data-protection/international-dimension-data-protection_en?prefLang=de"
            target="_blank"
            rel="noopener noreferrer"
          >
            Informationen der EU-Kommission
          </a>
          .
        </p>
      </section>

      <section id="speicherung">
        <h2>Allgemeine Informationen zur Datenspeicherung und Löschung</h2>
        <p>
          Wir löschen personenbezogene Daten, die wir verarbeiten, gemäß den gesetzlichen Bestimmungen, sobald die
          zugrundeliegenden Einwilligungen widerrufen werden oder keine weiteren rechtlichen Grundlagen für die
          Verarbeitung bestehen. Dies betrifft Fälle, in denen der ursprüngliche Verarbeitungszweck entfällt oder
          die Daten nicht mehr benötigt werden. Ausnahmen von dieser Regelung bestehen, wenn gesetzliche Pflichten
          oder besondere Interessen eine längere Aufbewahrung oder Archivierung der Daten erfordern.
        </p>
        <p>
          Bei mehreren Angaben zur Aufbewahrungsdauer oder Löschungsfristen eines Datums ist stets die längste
          Frist maßgeblich. Daten, die nicht mehr für den ursprünglich vorgesehenen Zweck, sondern aufgrund
          gesetzlicher Vorgaben oder anderer Gründe aufbewahrt werden, verarbeiten wir ausschließlich zu den
          Gründen, die ihre Aufbewahrung rechtfertigen. Die Fristen, die für einzelne Verarbeitungen gelten, nennen
          wir bei der jeweiligen Verarbeitung.
        </p>
      </section>

      <section id="rechte">
        <h2>Rechte der betroffenen Personen</h2>
        <p>
          Rechte der betroffenen Personen aus der DSGVO: Ihnen stehen als Betroffene nach der DSGVO verschiedene
          Rechte zu, die sich insbesondere aus Art. 15 bis 21 DSGVO ergeben:
        </p>
        <ul>
          <li>
            <strong>
              Widerspruchsrecht: Sie haben das Recht, aus Gründen, die sich aus Ihrer besonderen Situation
              ergeben, jederzeit gegen die Verarbeitung der Sie betreffenden personenbezogenen Daten, die aufgrund
              von Art. 6 Abs. 1 lit. e oder f DSGVO erfolgt, Widerspruch einzulegen; dies gilt auch für ein auf
              diese Bestimmungen gestütztes Profiling. Werden die Sie betreffenden personenbezogenen Daten
              verarbeitet, um Direktwerbung zu betreiben, haben Sie das Recht, jederzeit Widerspruch gegen die
              Verarbeitung der Sie betreffenden personenbezogenen Daten zum Zwecke derartiger Werbung einzulegen;
              dies gilt auch für das Profiling, soweit es mit solcher Direktwerbung in Verbindung steht.
            </strong>
          </li>
          <li>
            <strong>Widerrufsrecht bei Einwilligungen:</strong> Sie haben das Recht, erteilte Einwilligungen
            jederzeit zu widerrufen. Wie das bei der Einwilligung in die Verarbeitung von Gesundheitsdaten
            funktioniert, steht im Abschnitt „Trainings- und Gesundheitsdaten“.
          </li>
          <li>
            <strong>Auskunftsrecht:</strong> Sie haben das Recht, eine Bestätigung darüber zu verlangen, ob
            betreffende Daten verarbeitet werden und auf Auskunft über diese Daten sowie auf weitere Informationen
            und Kopie der Daten entsprechend den gesetzlichen Vorgaben.
          </li>
          <li>
            <strong>Recht auf Berichtigung:</strong> Sie haben entsprechend den gesetzlichen Vorgaben das Recht,
            die Vervollständigung der Sie betreffenden Daten oder die Berichtigung der Sie betreffenden
            unrichtigen Daten zu verlangen.
          </li>
          <li>
            <strong>Recht auf Löschung und Einschränkung der Verarbeitung:</strong> Sie haben nach Maßgabe der
            gesetzlichen Vorgaben das Recht, zu verlangen, dass Sie betreffende Daten unverzüglich gelöscht
            werden, bzw. alternativ nach Maßgabe der gesetzlichen Vorgaben eine Einschränkung der Verarbeitung der
            Daten zu verlangen.
          </li>
          <li>
            <strong>Recht auf Datenübertragbarkeit:</strong> Sie haben das Recht, Sie betreffende Daten, die Sie
            uns bereitgestellt haben, nach Maßgabe der gesetzlichen Vorgaben in einem strukturierten, gängigen und
            maschinenlesbaren Format zu erhalten oder deren Übermittlung an einen anderen Verantwortlichen zu
            fordern.
          </li>
          <li>
            <strong>Beschwerde bei Aufsichtsbehörde:</strong> Unbeschadet eines anderweitigen
            verwaltungsrechtlichen oder gerichtlichen Rechtsbehelfs haben Sie das Recht auf Beschwerde bei einer
            Datenschutzaufsichtsbehörde, wenn Sie der Ansicht sind, dass die Verarbeitung Ihrer personenbezogenen
            Daten gegen die DSGVO verstößt. Die Beschwerde kann insbesondere bei einer Aufsichtsbehörde in dem
            Mitgliedstaat Ihres gewöhnlichen Aufenthaltsorts, Ihres Arbeitsplatzes oder des Orts des
            mutmaßlichen Verstoßes eingelegt werden.
          </li>
        </ul>
        <p>
          Anfragen zu Ihren Rechten richten Sie an die Adresse im Abschnitt „Verantwortlicher“ oder über das{" "}
          <Link to="/kontakt">Kontaktformular</Link> (Thema „Datenschutz / Löschung“).
        </p>
      </section>
    </>
  );
}

export function PrivacyHostingSection() {
  return (
    <section id="hosting">
      <h2>Bereitstellung des Onlineangebots und Webhosting</h2>
      <p>
        Wir verarbeiten die Daten der Nutzer, um ihnen unsere Online-Dienste zur Verfügung stellen zu können. Zu
        diesem Zweck verarbeiten wir die IP-Adresse des Nutzers, die notwendig ist, um die Inhalte und Funktionen
        unserer Online-Dienste an den Browser oder das Endgerät der Nutzer zu übermitteln.
      </p>
      <ul>
        <li>
          <strong>Verarbeitete Datenarten:</strong> Nutzungsdaten (z. B. Seitenaufrufe), Meta-, Kommunikations- und
          Verfahrensdaten (z. B. IP-Adressen, Zeitangaben), Protokolldaten (z. B. Logfiles).
        </li>
        <li>
          <strong>Zwecke und berechtigte Interessen:</strong> Bereitstellung des Onlineangebotes,
          informationstechnische Infrastruktur, Sicherheitsmaßnahmen.
        </li>
        <li>
          <strong>Rechtsgrundlage:</strong> Berechtigte Interessen (Art. 6 Abs. 1 S. 1 lit. f) DSGVO).
        </li>
      </ul>
      <p>
        <strong>Erhebung von Zugriffsdaten und Logfiles:</strong> Der Zugriff auf unser Onlineangebot wird in Form
        von sogenannten „Server-Logfiles“ protokolliert. Zu den Serverlogfiles können die Adresse und der Name der
        abgerufenen Webseiten und Dateien, Datum und Uhrzeit des Abrufs, übertragene Datenmengen, Meldung über
        erfolgreichen Abruf, Browsertyp nebst Version, das Betriebssystem des Nutzers, Referrer URL (die zuvor
        besuchte Seite) und im Regelfall IP-Adressen und der anfragende Provider gehören. Die Serverlogfiles
        können zum einen zu Sicherheitszwecken eingesetzt werden, z. B. um eine Überlastung der Server zu
        vermeiden (insbesondere im Fall von missbräuchlichen Angriffen), und zum anderen, um die Auslastung der
        Server und ihre Stabilität sicherzustellen. <strong>Löschung von Daten:</strong> Logfile-Informationen
        werden für die Dauer von maximal 30 Tagen gespeichert und danach gelöscht oder anonymisiert. Daten,
        deren weitere Aufbewahrung zu Beweiszwecken erforderlich ist, sind bis zur endgültigen Klärung des
        jeweiligen Vorfalls von der Löschung ausgenommen.
      </p>
      <p>
        <strong>Hetzner:</strong> Wir mieten Speicherplatz, Rechenkapazität und Software bei einem Serveranbieter.{" "}
        <strong>Dienstanbieter:</strong> Hetzner Online GmbH, Industriestr. 25, 91710 Gunzenhausen, Deutschland.{" "}
        <strong>Website:</strong>{" "}
        <a href="https://www.hetzner.com" target="_blank" rel="noopener noreferrer">
          https://www.hetzner.com
        </a>
        . <strong>Datenschutz und Auftragsverarbeitungsvertrag:</strong>{" "}
        <a
          href="https://docs.hetzner.com/de/general/company-and-policy/data-protection-at-hetzner"
          target="_blank"
          rel="noopener noreferrer"
        >
          docs.hetzner.com
        </a>
        .
      </p>
    </section>
  );
}

export function PrivacyClosingSections() {
  return (
    <>
      <section id="aenderung">
        <h2>Änderung und Aktualisierung</h2>
        <p>
          Wir bitten Sie, sich regelmäßig über den Inhalt unserer Datenschutzerklärung zu informieren. Wir passen
          die Datenschutzerklärung an, sobald die Änderungen der von uns durchgeführten Datenverarbeitungen dies
          erforderlich machen. Wir informieren Sie, sobald durch die Änderungen eine Mitwirkungshandlung Ihrerseits
          (z. B. Einwilligung) oder eine sonstige individuelle Benachrichtigung erforderlich wird.
        </p>
        <p>
          Sofern wir in dieser Datenschutzerklärung Adressen und Kontaktinformationen von Unternehmen und
          Organisationen angeben, bitten wir zu beachten, dass die Adressen sich über die Zeit ändern können und
          bitten die Angaben vor Kontaktaufnahme zu prüfen.
        </p>
        <p>
          Für uns zuständige Aufsichtsbehörde: Die Landesbeauftragte für den Datenschutz und für das Recht auf
          Akteneinsicht Brandenburg (LDA), Stahnsdorfer Damm 77, 14532 Kleinmachnow,{" "}
          <a href="https://www.lda.brandenburg.de" target="_blank" rel="noopener noreferrer">
            https://www.lda.brandenburg.de
          </a>
        </p>
      </section>

      <section id="begriffe">
        <h2>Begriffsdefinitionen</h2>
        <p>
          In diesem Abschnitt erhalten Sie eine Übersicht über die in dieser Datenschutzerklärung verwendeten
          Begrifflichkeiten. Soweit die Begrifflichkeiten gesetzlich definiert sind, gelten deren gesetzliche
          Definitionen. Die nachfolgenden Erläuterungen sollen dagegen vor allem dem Verständnis dienen.
        </p>
        <ul>
          <li>
            <strong>Bestandsdaten:</strong> Informationen, die für die Identifikation und Verwaltung von
            Vertragspartnern, Benutzerkonten, Profilen und ähnlichen Zuordnungen notwendig sind (z. B. Namen,
            E-Mail-Adressen, Benutzer-IDs).
          </li>
          <li>
            <strong>Inhaltsdaten:</strong> Informationen, die im Zuge der Erstellung, Bearbeitung und
            Veröffentlichung von Inhalten generiert werden, z. B. Texte sowie die Metadaten dazu.
          </li>
          <li>
            <strong>Kontaktdaten:</strong> Informationen, die die Kommunikation mit Personen ermöglichen, z.
            B. E-Mail-Adressen.
          </li>
          <li>
            <strong>Meta-, Kommunikations- und Verfahrensdaten:</strong> Informationen darüber, wie Daten
            verarbeitet, übermittelt und verwaltet werden, z. B. Zeitstempel, IP-Adressen und Protokolle.
          </li>
          <li>
            <strong>Nutzungsdaten:</strong> Informationen darüber, wie Nutzer mit digitalen Angeboten
            interagieren, z. B. Seitenaufrufe, Zeitstempel, Geräteinformationen.
          </li>
          <li>
            <strong>Personenbezogene Daten:</strong> alle Informationen, die sich auf eine identifizierte oder
            identifizierbare natürliche Person beziehen; als identifizierbar wird eine natürliche Person
            angesehen, die direkt oder indirekt, insbesondere mittels Zuordnung zu einer Kennung wie einem
            Namen, zu einer Kennnummer, zu Standortdaten, zu einer Online-Kennung oder zu einem oder mehreren
            besonderen Merkmalen identifiziert werden kann.
          </li>
          <li>
            <strong>Protokolldaten:</strong> Informationen über Ereignisse oder Aktivitäten, die in einem System
            protokolliert wurden, typischerweise Zeitstempel, IP-Adressen, Benutzeraktionen und Fehlermeldungen.
          </li>
          <li>
            <strong>Verantwortlicher:</strong> die natürliche oder juristische Person, Behörde, Einrichtung oder
            andere Stelle, die allein oder gemeinsam mit anderen über die Zwecke und Mittel der Verarbeitung von
            personenbezogenen Daten entscheidet.
          </li>
          <li>
            <strong>Verarbeitung:</strong> jeder mit oder ohne Hilfe automatisierter Verfahren ausgeführte
            Vorgang im Zusammenhang mit personenbezogenen Daten, etwa Erheben, Auswerten, Speichern, Übermitteln
            oder Löschen.
          </li>
        </ul>
      </section>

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
    </>
  );
}
