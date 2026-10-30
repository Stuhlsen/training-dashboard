/* ============================================================
   FEATURES/LEGAL/PRIVACY-OWN-SECTIONS.TSX — Abschnitte der Datenschutz-
   erklärung, die der kostenlose Generator nicht kennt (Fahrplan 42, E4).
   Jeder Satz ist gegen den echten Datenfluss im Code geprüft:
     - Gesundheitsdaten: scripts/lib/wellness.js, Migrationen 0003/0035/0039,
       app/nginx.conf (/data/ ohne Zugangsprüfung)
     - intervals.icu: api/intervals/streams.ts + push.ts (Browser),
       scripts/lib/intervals.js (Sync)
     - Wahoo: scripts/lib/wahoo-fetch.js, admin-api/wahoo.js
     - Open-Meteo: api/geocoding.ts (Browser), scripts/lib/weather.js (Sync)
     - lokaler Speicher: alle localStorage-Zugriffe unter app/src/
     - Cookiebot: app/index.html
     - Kontakt/Feedback/Warteliste: Migrationen 0054, 0082, 0083
   Ändert sich einer dieser Flüsse, muss der Text mit (Stand-Datum in
   DatenschutzPage.tsx anheben).
   ============================================================ */

import { Link } from "react-router-dom";

export function PrivacyHealthSection() {
  return (
    <section id="gesundheitsdaten">
      <h2>Trainings- und Gesundheitsdaten</h2>
      <p>
        Das Dashboard wertet Ihr Training aus. Dafür verarbeiten wir Daten, die Rückschlüsse auf Ihre Gesundheit
        zulassen und deshalb „besondere Kategorien personenbezogener Daten“ nach Art. 9 DSGVO sind:
      </p>
      <ul>
        <li>Aktivitätsdaten mit Leistungs- und Pulswerten (z. B. Watt, Herzfrequenz, Dauer, Strecke).</li>
        <li>Tageswerte aus Ihrem intervals.icu-Konto: Schlaf, Ruhepuls, Herzfrequenzvariabilität (HRV), Gewicht.</li>
        <li>Ihr tägliches Befinden (Energie, Muskelgefühl, Stimmung) und eine optionale Notiz.</li>
        <li>Profilangaben: Geburtsdatum, Geschlecht, Körpergröße, Gewicht, Ruhe- und Maximalpuls.</li>
      </ul>
      <p>
        <strong>Rechtsgrundlage:</strong> Ihre ausdrückliche Einwilligung (Art. 9 Abs. 2 lit. a i. V. m. Art. 6 Abs.
        1 S. 1 lit. a DSGVO). Wir holen sie beim Anmelden ein. Ohne diese Einwilligung verarbeiten wir die Daten
        nicht.
      </p>
      <p>
        <strong>Widerruf:</strong> Sie können die Einwilligung jederzeit widerrufen. Weil das Dashboard ohne diese
        Daten nicht funktioniert, bedeutet der Widerruf, dass Ihr Konto komplett gelöscht wird. Das beantragen Sie
        in den Einstellungen unter „Datenschutz &amp; Account“ oder über das{" "}
        <Link to="/kontakt">Kontaktformular</Link>. Wir führen die Löschung unverzüglich aus, spätestens innerhalb
        eines Monats (Art. 12 Abs. 3 DSGVO). Die Rechtmäßigkeit der Verarbeitung bis dahin bleibt unberührt.
      </p>
      <p>
        <strong>Wer sieht Ihre Daten?</strong> Die vom Dashboard erzeugten Auswertungsdateien (Aktivitäten,
        Belastungs- und Leistungswerte, Tageswerte wie Schlaf, Ruhepuls und HRV) werden unter dem von Ihnen
        gewählten Pseudonym angezeigt und sind derzeit ohne Anmeldung abrufbar. Ihr tägliches Befinden und Ihre
        Notiz sind nur sichtbar, wenn Sie das in den Einstellungen freigeben (Voreinstellung: nicht sichtbar).
        Zugangsdaten zu Drittdiensten und Ihren groben Standort kann nur Ihr eigenes Konto lesen.
      </p>
      <p>
        <strong>Speicherdauer:</strong> bis zur Löschung Ihres Kontos.
      </p>
    </section>
  );
}

export function PrivacyServicesSections() {
  return (
    <>
      <section id="intervals">
        <h2>intervals.icu</h2>
        <p>
          Die Trainingsdaten stammen aus Ihrem Konto bei intervals.icu. Dafür hinterlegen Sie in den Einstellungen
          Ihren intervals.icu-API-Schlüssel und Ihre Athleten-ID. Beides speichern wir in unserer Datenbank; nur
          Ihr eigenes Konto und unser Abgleich-Dienst können es lesen.
        </p>
        <ul>
          <li>
            <strong>Server:</strong> Ein Abgleich-Dienst auf unserem Server ruft mit Ihrem Schlüssel regelmäßig
            Aktivitäten, Tageswerte (Schlaf, Ruhepuls, HRV, Gewicht) und Leistungskurven bei intervals.icu ab und
            erzeugt daraus die Auswertung.
          </li>
          <li>
            <strong>Browser:</strong> Für einzelne Funktionen spricht Ihr Browser direkt mit intervals.icu: er
            lädt die Sekundenwerte (Watt, Puls) einer Aktivität und überträgt geplante Einheiten in Ihren
            intervals.icu-Kalender. Dabei sieht intervals.icu Ihre IP-Adresse.
          </li>
        </ul>
        <p>
          <strong>Anbieter:</strong> intervals.icu,{" "}
          <a href="https://intervals.icu" target="_blank" rel="noopener noreferrer">
            https://intervals.icu
          </a>{" "}
          (eigene Datenschutzhinweise dort). <strong>Rechtsgrundlagen:</strong> Vertragserfüllung (Art. 6 Abs. 1 S.
          1 lit. b DSGVO) und, soweit Gesundheitsdaten betroffen sind, Ihre Einwilligung (Art. 9 Abs. 2 lit. a
          DSGVO). Sie beenden die Verbindung, indem Sie den Schlüssel in den Einstellungen ändern oder bei
          intervals.icu widerrufen.
        </p>
      </section>

      <section id="wahoo">
        <h2>Wahoo (optional)</h2>
        <p>
          Wenn Sie in den Einstellungen Ihr Wahoo-Konto verbinden, speichern wir die dabei ausgestellten Zugangs-
          Token in einer Tabelle, die nur der Abgleich-Dienst auf unserem Server lesen kann. Dieser ruft in
          regelmäßigen Abständen Ihre Fahrten bei Wahoo ab und speichert davon nur Eckdaten (keine GPS-Daten, keine
          Datei-Adressen). Ihr Browser spricht dafür nicht mit Wahoo, außer bei der Anmeldung (Weiterleitung zu
          Wahoo).
        </p>
        <p>
          <strong>Anbieter:</strong> Wahoo Fitness, USA (Drittland, s. „Internationale Datentransfers“).{" "}
          <strong>Rechtsgrundlagen:</strong> Einwilligung (Art. 6 Abs. 1 S. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO).{" "}
          <strong>Widerruf:</strong> Sie trennen die Verbindung in den Einstellungen; dann löschen wir die von Wahoo
          bezogenen Daten.
        </p>
      </section>

      <section id="openmeteo">
        <h2>Open-Meteo (Ortssuche und Wettervorhersage)</h2>
        <ul>
          <li>
            <strong>Ortssuche (Browser):</strong> Suchen Sie in den Einstellungen nach einer Stadt, sendet Ihr
            Browser den eingetippten Suchbegriff direkt an den Geocoding-Dienst von Open-Meteo. Dabei sieht
            Open-Meteo Ihre IP-Adresse. Wir speichern nur den gewählten Ort.
          </li>
          <li>
            <strong>Vorhersage (Server):</strong> Der Abgleich-Dienst fragt für Ihren gespeicherten Ort die
            Wettervorhersage bei Open-Meteo ab. Dafür verwenden wir Koordinaten, die auf zwei Nachkommastellen
            gerundet sind (etwa 1,1 km Ungenauigkeit). Es werden weder Ihr Name noch Ihre Kennung mitgeschickt.
            In den ausgelieferten Dateien stehen nur Wetterwerte, nie Koordinaten. Die gerundeten Koordinaten
            kann nur Ihr eigenes Konto lesen.
          </li>
        </ul>
        <p>
          <strong>Anbieter:</strong> Open-Meteo,{" "}
          <a href="https://open-meteo.com" target="_blank" rel="noopener noreferrer">
            https://open-meteo.com
          </a>
          . <strong>Rechtsgrundlage:</strong> Vertragserfüllung (Art. 6 Abs. 1 S. 1 lit. b DSGVO); die Ortsangabe
          ist freiwillig. Die Wetterdaten stehen unter CC BY 4.0.
        </p>
      </section>
    </>
  );
}

export function PrivacyStorageSections() {
  return (
    <>
      <section id="speicher">
        <h2>Cookies und lokaler Speicher</h2>
        <p>
          Wir setzen selbst keine Cookies. Das Dashboard speichert aber Einstellungen und Merkhilfen im lokalen
          Speicher Ihres Browsers (localStorage). Sie bleiben auf Ihrem Gerät und werden nicht an uns übertragen. Das
          ist für die gewünschte Funktion unbedingt erforderlich (§ 25 Abs. 2 Nr. 2 TDDDG), deshalb brauchen wir
          dafür keine Einwilligung. Sie können alles jederzeit in den Browser-Einstellungen löschen.
        </p>
        <table className="legal-table">
          <thead>
            <tr>
              <th>Eintrag</th>
              <th>Zweck</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Anmeldesitzung</td>
              <td>hält Sie angemeldet (von der Anmelde-Software angelegt)</td>
            </tr>
            <tr>
              <td>active_athlete, active_sport</td>
              <td>gewählte Person und Sportart bleiben beim nächsten Besuch erhalten</td>
            </tr>
            <tr>
              <td>checkin_enabled, checkin_prompt_seen_…</td>
              <td>Ihre Einstellung zum täglichen Check-in und ob die Abfrage heute schon kam</td>
            </tr>
            <tr>
              <td>streamer_mode</td>
              <td>Ihre Einstellung für den Streamer-Modus</td>
            </tr>
            <tr>
              <td>explorer_…</td>
              <td>gewählter Zeitraum und Szenarien in der Analyse</td>
            </tr>
            <tr>
              <td>ftp-rescale-dismissed:…</td>
              <td>merkt, dass Sie einen Hinweis zur FTP-Anpassung weggeklickt haben</td>
            </tr>
            <tr>
              <td>Ernährung: Hinweise, Einkaufsliste, Küchen-Timer</td>
              <td>bereits gesehene Hinweise, abgehakte Einkäufe, laufende Timer, Stummschaltung</td>
            </tr>
          </tbody>
        </table>
        <p>Die Einträge mit Kennung (…) enthalten die interne Kennung Ihres Kontos, aber keine Klarnamen.</p>
      </section>

      <section id="cookiebot">
        <h2>Einwilligungsverwaltung (Cookiebot)</h2>
        <p>
          Beim Aufruf der Seiten laden wir ein Skript des Dienstes Cookiebot (Usercentrics, Dänemark) von{" "}
          <code>consent.cookiebot.com</code>. Es verwaltet Einwilligungen für Cookies und ähnliche Techniken. Dabei
          wird Ihre IP-Adresse an Cookiebot übertragen, und der Dienst speichert Ihre Auswahl in einem eigenen
          Cookie. <strong>Rechtsgrundlage:</strong> berechtigtes Interesse (Art. 6 Abs. 1 S. 1 lit. f DSGVO) an
          einem nachweisbaren Umgang mit Einwilligungen. Wir verwenden aktuell weder Reichweitenmessung noch
          Werbung noch eingebundene Dienste Dritter, die eine Einwilligung brauchen.
        </p>
      </section>
    </>
  );
}

export function PrivacyAccountSections() {
  return (
    <>
      <section id="konto">
        <h2>Registrierung, Anmeldung und Nutzerkonto</h2>
        <p>
          Ein Nutzerkonto gibt es derzeit nur auf Einladung. Dafür verarbeiten wir Ihre E-Mail-Adresse, Ihr
          Passwort (nur als gesicherter Hash, nicht im Klartext) und das von Ihnen gewählte Pseudonym. Sie dürfen
          statt Ihres Klarnamens ein Pseudonym verwenden. Bei Anmeldung und Nutzung speichern wir die IP-Adresse
          und den Zeitpunkt der jeweiligen Handlung zum Schutz vor Missbrauch und unbefugter Nutzung. Eine
          Weitergabe an Dritte erfolgt grundsätzlich nicht, es sei denn, sie ist zur Verfolgung unserer Ansprüche
          erforderlich oder es besteht eine gesetzliche Verpflichtung hierzu. Die Anmeldung läuft über Software auf
          unserem eigenen Server, nicht über einen fremden Anbieter.
        </p>
        <p>
          <strong>Rechtsgrundlagen:</strong> Vertragserfüllung (Art. 6 Abs. 1 S. 1 lit. b DSGVO) und berechtigte
          Interessen (Art. 6 Abs. 1 S. 1 lit. f DSGVO).
        </p>
        <p>
          <strong>Löschung:</strong> Sie stellen in den Einstellungen unter „Datenschutz &amp; Account“ einen
          Löschantrag. Wir prüfen den Antrag und löschen Ihr Konto samt zugehöriger Daten unverzüglich, spätestens
          innerhalb eines Monats. Das ist kein Sofort-Löschen per Knopfdruck, sondern ein Antrag, den wir
          bearbeiten.
        </p>
      </section>

      <section id="kontakt">
        <h2>Kontakt- und Anfrageverwaltung</h2>
        <p>
          Bei Kontaktaufnahme per E-Mail oder über das <Link to="/kontakt">Kontaktformular</Link> verarbeiten wir
          die Angaben, die Sie uns schicken, nur um Ihre Anfrage zu beantworten.
        </p>
        <ul>
          <li>
            <strong>Daten im Formular:</strong> Name (optional), E-Mail-Adresse, Thema und Nachricht. Wir speichern
            dabei keine IP-Adresse und setzen kein Tracking ein.
          </li>
          <li>
            <strong>Missbrauchsschutz:</strong> Ein verstecktes Feld und eine Begrenzung der Nachrichten je
            Zeitfenster und je E-Mail-Adresse; kein Captcha eines Drittanbieters.
          </li>
          <li>
            <strong>Speicherdauer:</strong> Nachrichten aus dem Kontaktformular löschen wir nach 90 Tagen. E-Mails
            löschen wir, sobald die Anfrage erledigt ist und keine Aufbewahrungspflicht besteht.
          </li>
          <li>
            <strong>Rechtsgrundlagen:</strong> Vertragserfüllung und vorvertragliche Anfragen (Art. 6 Abs. 1 S. 1
            lit. b DSGVO), berechtigte Interessen (Art. 6 Abs. 1 S. 1 lit. f DSGVO).
          </li>
        </ul>
      </section>

      <section id="feedback">
        <h2>Feedback-Pinnwand</h2>
        <p>
          Angemeldete Nutzer können Feedback hinterlassen. Wir speichern Ihren Text, ein optionales Thema, einen
          optionalen Anzeigenamen und, wenn Sie angemeldet sind, die Zuordnung zu Ihrem Konto. Beiträge erscheinen
          erst auf der Pinnwand, wenn wir sie freigegeben haben, und sind dann öffentlich lesbar. Schreiben Sie
          deshalb keine privaten Angaben hinein. Wenn Sie Ihr Konto löschen, bleibt der Beitrag ohne Kontobezug
          erhalten, sofern Sie nicht ausdrücklich seine Löschung verlangen.{" "}
          <strong>Rechtsgrundlage:</strong> berechtigte Interessen (Art. 6 Abs. 1 S. 1 lit. f DSGVO) an
          Rückmeldungen zur Verbesserung des Angebots.
        </p>
      </section>

      <section id="warteliste">
        <h2>Warteliste (Benachrichtigung über den Start)</h2>
        <p>
          Auf der Startseite können Sie sich in eine Warteliste eintragen. Dafür speichern wir Ihre
          E-Mail-Adresse, den Eintragungsweg und den Zeitpunkt. Wir nutzen die Adresse nur, um Sie zu
          benachrichtigen, sobald die Anmeldung startet. Wir tragen Sie nur ein, wenn Sie vorher das
          Einwilligungs-Häkchen setzen.
        </p>
        <p>
          <strong>Rechtsgrundlage:</strong> Einwilligung (Art. 6 Abs. 1 S. 1 lit. a DSGVO).{" "}
          <strong>Widerruf:</strong> jederzeit formlos, z. B. über das <Link to="/kontakt">Kontaktformular</Link>; wir
          löschen die Adresse dann. Ohne Widerruf speichern wir sie bis zur Benachrichtigung über den Start.
        </p>
      </section>
    </>
  );
}
