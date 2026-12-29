/* Tests: RLS-Policies aus supabase/migrations/*.sql GEGEN DAS ECHTE
   dashboard-dev-Projekt (kein Mock) — Accounts "Stuhlsen" (Athlet 1) +
   "Trainer-ST" (dessen Coach), die einzige in dashboard-dev bereits real
   verknüpfte Coach-Athlet-Beziehung (per Live-Check ermittelt — die
   ursprünglich angenommenen generischen "athlet-test"/"trainer-test"-
   Accounts aus dem Phase-0-Konzept existieren so nicht; dashboard-dev
   spiegelt stattdessen zwei echte Paare: Trainer-ST↔Stuhlsen,
   Trainer-DZ↔hc_diZee).

   Läuft NUR mit Live-Credentials in .env (s. .claude/skills/sync-pipeline "RLS-Testsuite"):
     SUPABASE_URL, SUPABASE_ANON_KEY,
     SUPABASE_ATHLETE1_EMAIL/_PASSWORD   (Account "Stuhlsen")
     SUPABASE_TRAINER_EMAIL/_PASSWORD    (Account "Trainer-ST")
   Fehlen sie (z. B. in CI), überspringt die Datei sich selbst komplett —
   kein Fehlschlag, nur ein einzelner "skipped"-Eintrag in der npm-test-
   Ausgabe. Kein npm-Package nötig: reine fetch-Aufrufe gegen Auth-REST
   (grant_type=password) und PostgREST, analog zu
   scripts/migrate-plan-to-supabase.js.

   VORAUSSETZUNG in dashboard-dev: Trainer-ST ist als Coach von Stuhlsen
   eingetragen (profiles.coach_id) — wird im before()-Hook geprüft; ist
   die Verknüpfung nicht (mehr) gesetzt, überspringen die coach-abhängigen
   Tests einzeln mit klarer Meldung statt falsch grün oder falsch rot zu
   laufen.

   EINSCHRÄNKUNG (bewusst, s. docs/offene-punkte.md-Eintrag zu diesem
   Punkt): nur EIN Coach-Athlet-Paar wird hier verwendet. Für "Trainer B
   darf Athlet A nicht sehen" bräuchte es eigentlich Trainer-DZ als
   zweite Identität — bewusst nicht einbezogen, um dessen reale
   Coach-Beziehung zu hc_diZee nicht anzufassen. Als Ersatz-Nachweis, dass
   is_coach_of()/athlete_id-Vergleich wirklich greifen (nicht nur zufällig
   durchlaufen), nutzen die "fremd"-Tests unten die jeweils ANDERE eigene
   Test-Identität als nicht-zugehörige athlete_id (z. B. athlete_id =
   Trainer-STs eigene profile-id beim Insert-Versuch durch Stuhlsen) bzw.
   eine nicht existierende UUID — das ist ein echter, existierender
   profiles-Datensatz (bzw. bewusst gar keiner), nur eben keiner, den die
   handelnde Person besitzt oder coacht. Eine echte Cross-Tenant-Isolation
   zwischen zwei ATHLETEN ist damit nicht abgedeckt.

   Rezepte: seit 0071 (Fahrplan 29 V1, Sperre S1-12) schreiben Athleten `recipes`
   nicht mehr direkt. Setup-Zeilen legt deshalb der Service-Key an
   (insertRecipeSetup); die Tests, die den Athleten-Zugriff prüfen, nutzen weiter
   den Athleten-Token und erwarten die Sperre.

   Aufräumen: jede Testzeile wird über `cleanupTasks` nachverfolgt und im
   after()-Hook wieder entfernt bzw. der Originalzustand (wellbeing_public,
   trainer_view_prefs) wiederhergestellt — s. Kopfkommentar-Anforderung
   "keine Test-Daten hinterlassen". Schlägt ein Cleanup-Schritt fehl, wirft
   after() am Ende trotzdem (nach Versuch ALLER Schritte) mit einer Liste
   der hängengebliebenen Reste, statt das stillschweigend zu verschlucken. */

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { ENV } from "../scripts/lib/env.js";

const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_ATHLETE1_EMAIL, SUPABASE_ATHLETE1_PASSWORD } =
  ENV;
const { SUPABASE_TRAINER_EMAIL, SUPABASE_TRAINER_PASSWORD } = ENV;
const { SUPABASE_ATHLETE2_EMAIL, SUPABASE_ATHLETE2_PASSWORD } = ENV;

const HAS_CREDS = !!(
  SUPABASE_URL &&
  SUPABASE_ANON_KEY &&
  SUPABASE_ATHLETE1_EMAIL &&
  SUPABASE_ATHLETE1_PASSWORD &&
  SUPABASE_TRAINER_EMAIL &&
  SUPABASE_TRAINER_PASSWORD
);

if (!HAS_CREDS) {
  test(
    "supabase-rls: übersprungen (keine Live-Credentials in .env)",
    {
      skip: 'SUPABASE_URL/SUPABASE_ANON_KEY/SUPABASE_ATHLETE1_*/SUPABASE_TRAINER_* fehlen — s. .claude/skills/sync-pipeline "RLS-Testsuite"',
    },
    () => {}
  );
} else {
  // --- REST-Helfer (analog scripts/migrate-plan-to-supabase.js) ---------

  async function signIn(email, password) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
      body: JSON.stringify({ email, password }),
    });
    if (!res.ok) {
      throw new Error(`Supabase-Login fehlgeschlagen (HTTP ${res.status}): ${await res.text()}`);
    }
    const json = await res.json();
    return { token: json.access_token, userId: json.user.id };
  }

  /** `token: null` => anon (apikey UND Authorization tragen den anon-Key,
   *  genau wie supabase-js es ohne Session tut).
   *
   *  ACHTUNG bei PATCH/DELETE-Negativtests (Nacharbeiten-Auftrag, Schritt 1):
   *  PostgREST/Postgres-RLS blenden bei UPDATE/DELETE nicht sichtbare Zeilen
   *  einfach aus der WHERE-Trefferliste aus — ein RLS-blockierter PATCH/DELETE
   *  liefert HTTP 200 mit `data: []`, KEINEN Fehlerstatus. `result.ok` bleibt
   *  also `true`, selbst wenn die RLS-Policy die Änderung verhindert hat. Ein
   *  "sollte scheitern"-Test MUSS deshalb `result.data?.length` prüfen, nicht
   *  `result.ok` — genau der Fehler, der in den ersten Fassungen der
   *  session_formats/athlete_formats-Blöcke steckte (s. Commit-Historie).
   *  Für POST (INSERT) gilt das NICHT: eine verletzte WITH-CHECK-Policy wirft
   *  dort einen echten Fehler (42501), `.ok` ist hier ein verlässlicher Test.
   *  Vollständige Durchsicht (Nacharbeiten-Auftrag Schritt 1): alle
   *  PATCH/DELETE-Aufrufe in dieser Datei durchgesehen — außerhalb der beiden
   *  bereits gefixten Stellen prüft keine weitere Negativ-Assertion `.ok`
   *  nach PATCH/DELETE (die übrigen sind Cleanup/Setup auf eigenen Zeilen,
   *  wo `.ok===true` das korrekte, positive Ergebnis ist). */
  async function rest(
    method,
    tablePath,
    { token = null, body, prefer = "return=representation" } = {}
  ) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token ?? SUPABASE_ANON_KEY}`,
      "Content-Type": "application/json",
    };
    if (prefer) headers.Prefer = prefer;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${tablePath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, ok: res.ok, data };
  }

  let athlete; // { token, userId }
  let trainer; // { token, userId }
  let stranger = null; // { token, userId } — Athlet 2: weder Besitzer noch Coach noch Admin (optional, s. before())
  let strangerUsable = false;
  let coachLinkOk = false;
  let testAthleteIsAdmin = false; // ob der test-Account is_admin=true hat → skip der Nicht-Admin-Tests
  let testTrainerIsAdmin = false; // ob der Trainer-Test-Account is_admin=true hat (er ist die Nicht-Admin-Identität der recipes-Verbotstests)
  let originalWellbeingPublic = null;
  let originalViewPrefs; // undefined = noch nicht geprüft, null = existierte nicht
  let originalIntervalsCredentials; // undefined = noch nicht geprüft, null = existierte nicht
  let originalSyncConfig; // undefined = noch nicht geprüft, null = existierte nicht (athlete_sync_config, 0023)
  let planTableReady = false; // training_plans (0028) lesbar? (Migration eingespielt)
  let planActiveAlready = false; // Athlet 1 hat bereits eine echte aktive training_plans-Zeile
  let cxTableReady = false; // coach_exchanges (0034) lesbar? (Migration eingespielt)
  let nutritionGoalsTableReady = false; // nutrition_goals (0058) lesbar? (Migration eingespielt)
  let recipeVotesTableReady = false; // recipe_votes (0063) lesbar? (Migration eingespielt)

  let mealPlanEntriesTableReady = false; // meal_plan_entries (0064) lesbar? (Migration eingespielt)

  /** Aufräum-Funktionen, LIFO im after()-Hook ausgeführt. Jede fängt ihre
   *  fehlgeschlagener Schritt nicht die restliche Aufräumung verhindert. */
  const cleanupTasks = [];

  before(async () => {
    athlete = await signIn(SUPABASE_ATHLETE1_EMAIL, SUPABASE_ATHLETE1_PASSWORD);
    trainer = await signIn(SUPABASE_TRAINER_EMAIL, SUPABASE_TRAINER_PASSWORD);

    // coach_id/is_admin sind seit Migration 0022 (#32) NICHT mehr auf der
    // Basistabelle gegrantet — die eigene Zeile inkl. dieser Spalten kommt
    // über die View profiles_visible (id = auth.uid()).
    const profileCheck = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=id,role,coach_id,is_admin,wellbeing_public`,
      { token: athlete.token }
    );
    const row = profileCheck.data?.[0];
    originalWellbeingPublic = row?.wellbeing_public ?? null;
    testAthleteIsAdmin = row?.is_admin ?? false;
    const trainerProfile = await rest(
      "GET",
      `profiles_visible?id=eq.${trainer.userId}&select=id,is_admin`,
      { token: trainer.token }
    );
    testTrainerIsAdmin = trainerProfile.data?.[0]?.is_admin ?? false;

    // Dritte Identität „Fremder": Athlet 2, nur wenn Credentials da sind und der
    // Account weder Admin noch Coach von Athlet 1 ist. Fehlt sie, überspringen
    // sich die Fremden-Tests einzeln (kein Fehlschlag der Suite).
    if (SUPABASE_ATHLETE2_EMAIL && SUPABASE_ATHLETE2_PASSWORD) {
      try {
        stranger = await signIn(SUPABASE_ATHLETE2_EMAIL, SUPABASE_ATHLETE2_PASSWORD);
        const strangerProfile = await rest(
          "GET",
          `profiles_visible?id=eq.${stranger.userId}&select=id,is_admin`,
          { token: stranger.token }
        );
        strangerUsable =
          strangerProfile.data?.[0]?.is_admin === false && row?.coach_id !== stranger.userId;
      } catch {
        stranger = null;
      }
    }
    coachLinkOk = !!row && row.role === "athlete" && row.coach_id === trainer.userId;

    const prefsCheck = await rest(
      "GET",
      `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}&select=categories`,
      { token: trainer.token }
    );
    originalViewPrefs = prefsCheck.data?.[0]?.categories ?? null;

    const credsCheck = await rest(
      "GET",
      `intervals_credentials?profile_id=eq.${athlete.userId}&select=api_key,intervals_athlete_id`,
      { token: athlete.token }
    );
    originalIntervalsCredentials = credsCheck.data?.[0] ?? null;

    // athlete_sync_config kann nach Migration 0023 bereits eine echte Zeile
    // für Athlet 1 tragen (Bestandsübernahme aus intervals_credentials) —
    // wie oben sichern und im Cleanup wiederherstellen statt zu löschen.
    const syncConfigCheck = await rest(
      "GET",
      `athlete_sync_config?profile_id=eq.${athlete.userId}&select=intervals_api_key,intervals_athlete_id,weather_lat,weather_lon`,
      { token: athlete.token }
    );
    originalSyncConfig = syncConfigCheck.data?.[0] ?? null;

    // training_plans (0028): Tabelle lesbar? Trägt Athlet 1 schon eine echte
    // aktive Zeile (ab E6 möglich)? — steuert unten die destruktiven Tests.
    const planProbe = await rest(
      "GET",
      `training_plans?athlete_id=eq.${athlete.userId}&select=id,is_active`,
      { token: athlete.token }
    );
    planTableReady = planProbe.ok;
    planActiveAlready = planTableReady && (planProbe.data ?? []).some((r) => r.is_active);

    // coach_exchanges (0034): Tabelle lesbar? (Migration eingespielt) —
    // steuert unten den Skip des gesamten Blocks, solange 0034 nach einem
    // frischen Merge noch nicht in dashboard-dev ist.
    const cxProbe = await rest(
      "GET",
      `coach_exchanges?athlete_id=eq.${athlete.userId}&select=id&limit=1`,
      { token: athlete.token }
    );
    cxTableReady = cxProbe.ok;

    // nutrition_goals (0058): Tabelle lesbar? (Migration eingespielt) —
    // steuert unten den Skip des gesamten Blocks, solange 0058 nach einem
    // frischen Merge noch nicht in dashboard-dev ist.
    const ngProbe = await rest(
      "GET",
      `nutrition_goals?profile_id=eq.${athlete.userId}&select=id&limit=1`,
      { token: athlete.token }
    );
    nutritionGoalsTableReady = ngProbe.ok;

    // recipe_votes (0063): Tabelle lesbar? (Migration eingespielt) — steuert unten den Skip.
    const rvProbe = await rest("GET", `recipe_votes?select=id&limit=1`, { token: athlete.token });
    recipeVotesTableReady = rvProbe.ok;

    // meal_plan_entries (0064): Tabelle lesbar? (Migration eingespielt)
    const mpeProbe = await rest("GET", `meal_plan_entries?select=id&limit=1`, {
      token: athlete.token,
    });
    mealPlanEntriesTableReady = mpeProbe.ok;
  });

  after(async () => {
    const failures = [];
    for (const task of cleanupTasks.reverse()) {
      try {
        await task();
      } catch (e) {
        failures.push(e.message);
      }
    }
    if (failures.length) {
      throw new Error(
        `RLS-Test-Aufräumung unvollständig — bitte in dashboard-dev manuell prüfen:\n` +
          failures.map((f) => ` - ${f}`).join("\n")
      );
    }
  });

  // --- 1. Grundvoraussetzung: Coach-Verknüpfung -------------------------

  test("Testaccounts: Trainer-ST ist als Coach von Stuhlsen eingetragen", () => {
    assert.equal(
      coachLinkOk,
      true,
      "profiles.coach_id von Stuhlsen zeigt nicht auf Trainer-ST — Coach-abhängige RLS-Tests unten werden übersprungen. " +
        "In dashboard-dev per SQL-Editor setzen: update profiles set coach_id = '<trainer-uid>' where id = '<athlete-uid>'"
    );
  });

  const coachSkip = () =>
    coachLinkOk ? false : "Coach-Verknüpfung Stuhlsen↔Trainer-ST fehlt (s. Test oben)";

  // --- 1b. profiles: Spalten-Härtung (GitHub Issue #32, Migration 0022) -
  // Vor 0022 lieferte ein unauth. GET /profiles die kompletten Zeilen inkl.
  // coach_id/is_admin. 0022: Basistabelle nur noch id/display_name/role/
  // wellbeing_public öffentlich; sensible Spalten der eigenen bzw. selbst
  // gecoachten Zeile ausschließlich über die View profiles_visible.

  test("profiles: anon liest die 4 öffentlichen Spalten, aber select=* / coach_id / is_admin scheitern", async () => {
    // Nur die 4 explizit gegranteten Spalten -> ok.
    const anonSafe = await rest("GET", "profiles?select=id,display_name,role,wellbeing_public", {
      token: null,
    });
    assert.equal(
      anonSafe.ok,
      true,
      `anon-Read der öffentlichen Spalten fehlgeschlagen: ${JSON.stringify(anonSafe.data)}`
    );
    assert.ok(
      Array.isArray(anonSafe.data) && anonSafe.data.length > 0,
      "profiles liefert anon keine Zeilen"
    );

    // Column-Grant statt Table-Grant: select=* deckt ungegrantete Spalten mit ab -> 42501.
    const anonAll = await rest("GET", "profiles?select=*", { token: null });
    assert.equal(anonAll.ok, false, "select=* auf profiles darf für anon nicht durchgehen (#32)");

    // Explizit angeforderte, nicht gegrantete Spalte -> harter Fehler.
    const anonCol = await rest("GET", "profiles?select=id,coach_id,is_admin", { token: null });
    assert.equal(
      anonCol.ok,
      false,
      "anon darf coach_id/is_admin nicht einmal explizit anfordern können (#32)"
    );
  });

  test("profiles: auch eingeloggt kein coach_id/is_admin über die Basistabelle", async () => {
    const authCol = await rest("GET", `profiles?id=eq.${athlete.userId}&select=coach_id,is_admin`, {
      token: athlete.token,
    });
    assert.equal(
      authCol.ok,
      false,
      "authenticated darf coach_id/is_admin nicht über die Basistabelle lesen (#32)"
    );
  });

  test("profiles_visible: Athlet sieht GENAU die eigene Zeile, mit coach_id/is_admin", async () => {
    const own = await rest("GET", "profiles_visible?select=id,coach_id,is_admin", {
      token: athlete.token,
    });
    assert.equal(own.ok, true, `profiles_visible-Read fehlgeschlagen: ${JSON.stringify(own.data)}`);
    assert.equal(
      own.data.length,
      1,
      "profiles_visible zeigt dem Athleten mehr/weniger als die eigene Zeile"
    );
    assert.equal(own.data[0].id, athlete.userId);
    assert.equal(
      "coach_id" in own.data[0],
      true,
      "profiles_visible muss coach_id der eigenen Zeile führen"
    );
    assert.equal(
      "is_admin" in own.data[0],
      true,
      "profiles_visible muss is_admin der eigenen Zeile führen"
    );
  });

  test("profiles_visible: anon bekommt nichts (kein GRANT)", async () => {
    const anonView = await rest("GET", "profiles_visible?select=id", { token: null });
    assert.equal(anonView.ok, false, "anon darf profiles_visible nicht lesen (#32)");
  });

  test("profiles_visible: Trainer sieht eigene Zeile UND die des gecoachten Athleten", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerView = await rest("GET", "profiles_visible?select=id,coach_id", {
      token: trainer.token,
    });
    assert.equal(trainerView.ok, true);
    const ids = trainerView.data.map((r) => r.id);
    assert.ok(
      ids.includes(trainer.userId),
      "profiles_visible führt die eigene Trainer-Zeile nicht"
    );
    assert.ok(
      ids.includes(athlete.userId),
      "profiles_visible führt die Zeile des gecoachten Athleten nicht"
    );
    const athleteRow = trainerView.data.find((r) => r.id === athlete.userId);
    assert.equal(athleteRow.coach_id, trainer.userId);
  });

  // --- 2. wellbeing_shared: anon sieht nur bei aktivem Toggle -----------
  // Regressionstest für den Bug, den Block B Teil 1 gefixt hat.

  const WB_DATE = "1999-12-31"; // Sentinel-Datum, real unbenutzt

  test("wellbeing_shared: anon sieht NICHTS, solange wellbeing_public=false ist", async () => {
    // Baseline erzwingen: Toggle aus. return=minimal, weil profiles seit
    // Migration 0022 (#32) nur noch Column-Grants hat — ein PATCH mit
    // return=representation würde beim RETURNING über alle Spalten an
    // is_admin/coach_id scheitern (genau wie supabase-js' .update() ohne
    // .select(), das die App nutzt).
    const off = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { wellbeing_public: false },
      prefer: "return=minimal",
    });
    assert.equal(off.ok, true, `Toggle-aus fehlgeschlagen: ${JSON.stringify(off.data)}`);
    cleanupTasks.push(async () => {
      const restore = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { wellbeing_public: originalWellbeingPublic ?? false },
        prefer: "return=minimal",
      });
      if (!restore.ok)
        throw new Error(
          `profiles.wellbeing_public nicht zurückgesetzt (Original: ${originalWellbeingPublic})`
        );
    });

    // Testzeile anlegen (note darf laut Schema nie öffentlich werden).
    const insert = await rest("POST", "wellbeing", {
      token: athlete.token,
      body: {
        athlete_id: athlete.userId,
        date: WB_DATE,
        energy: 3,
        muscle_feel: 2,
        mood: 4,
        note: "rls-test",
      },
    });
    assert.equal(
      insert.ok,
      true,
      `wellbeing-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `wellbeing?athlete_id=eq.${athlete.userId}&date=eq.${WB_DATE}`,
        {
          token: athlete.token,
        }
      );
      if (!del.ok)
        throw new Error(
          `wellbeing-Testzeile (${WB_DATE}) nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });

    const anonShared = await rest(
      "GET",
      `wellbeing_shared?athlete_id=eq.${athlete.userId}&date=eq.${WB_DATE}`,
      { token: null }
    );
    assert.equal(anonShared.ok, true);
    assert.deepEqual(
      anonShared.data,
      [],
      "wellbeing_shared zeigt Daten trotz deaktiviertem Toggle"
    );
  });

  test("wellbeing_shared: anon sieht energy/muscle_feel/mood NACH Toggle-an, aber nie note", async () => {
    const on = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { wellbeing_public: true },
      prefer: "return=minimal",
    });
    assert.equal(on.ok, true);

    const anonShared = await rest(
      "GET",
      `wellbeing_shared?athlete_id=eq.${athlete.userId}&date=eq.${WB_DATE}`,
      { token: null }
    );
    assert.equal(anonShared.ok, true);
    assert.equal(
      anonShared.data.length,
      1,
      "wellbeing_shared liefert die Testzeile nicht nach Toggle-an"
    );
    const row = anonShared.data[0];
    assert.equal(row.energy, 3);
    assert.equal(row.muscle_feel, 2);
    assert.equal(row.mood, 4);
    assert.equal("note" in row, false, "wellbeing_shared darf note NIE ausliefern");

    // Basistabelle bleibt für anon zu, auch bei aktivem Toggle.
    const anonBase = await rest(
      "GET",
      `wellbeing?athlete_id=eq.${athlete.userId}&date=eq.${WB_DATE}`,
      { token: null }
    );
    assert.equal(
      anonBase.ok,
      false,
      "anon darf die wellbeing-Basistabelle nicht direkt lesen (kein GRANT)"
    );
  });

  test("wellbeing: Trainer sieht note, anon nie — Basistabelle", async (t) => {
    // { skip: coachSkip() } wäre hier zu früh ausgewertet — die test()-Aufrufe
    // laufen synchron beim Modul-Laden, VOR dem async before()-Hook, der
    // coachLinkOk erst setzt. Deshalb dynamisch innerhalb der Testfunktion
    // prüfen (TestContext.skip()) statt über die statische skip-Option.
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest(
      "GET",
      `wellbeing?athlete_id=eq.${athlete.userId}&date=eq.${WB_DATE}&select=note,energy`,
      { token: trainer.token }
    );
    assert.equal(trainerRead.ok, true);
    assert.equal(trainerRead.data.length, 1);
    assert.equal(trainerRead.data[0].note, "rls-test");
  });

  // --- 3. proposals -------------------------------------------------------

  test("proposals: Athlet legt eigenen Vorschlag an (Claude-Import-Pfad), anon sieht ihn (S1, seit Migration 0010)", async () => {
    const insert = await rest("POST", "proposals", {
      token: athlete.token,
      body: {
        athlete_id: athlete.userId,
        created_by: athlete.userId,
        source: "claude",
        op: "cancel",
        payload: {},
      },
    });
    assert.equal(insert.ok, true, `Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`);
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `proposals?id=eq.${id}`, { token: athlete.token });
      if (!del.ok || del.data.length !== 1)
        throw new Error(`proposals-Testzeile ${id} nicht gelöscht`);
    });

    // S1 (docs/phase-6-konzept-sichtbarkeit.md): proposals sind öffentlich
    // lesbar, "Portfolio-Kern" — Migration 0010 (Security-Review Etappe B,
    // Fund 1, 31.07.2026) hat die dafür fehlende anon-Policy nachgezogen.
    // Vorher lief dieser Test genau umgekehrt (anon durfte NICHT lesen) —
    // das war ein Bug (S1 unimplementiert), keine gewollte Sperre.
    const anonRead = await rest("GET", `proposals?id=eq.${id}`, { token: null });
    assert.equal(
      anonRead.ok,
      true,
      `anon soll proposals lesen dürfen (S1): ${JSON.stringify(anonRead.data)}`
    );
    assert.equal(anonRead.data.length, 1);
  });

  test("proposals: Athlet kann KEINEN Vorschlag für eine fremde athlete_id anlegen (RLS, nicht nur App-Gate)", async () => {
    const insert = await rest("POST", "proposals", {
      token: athlete.token,
      // athlete-test ist weder athlete_id noch Coach von trainer-tests eigener profile-id.
      body: {
        athlete_id: trainer.userId,
        created_by: athlete.userId,
        source: "claude",
        op: "cancel",
        payload: {},
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde athlete_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  test("proposals: Trainer erstellt für seinen Athleten, Athlet entscheidet, Trainer kann Entscheidung NICHT überschreiben", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const insert = await rest("POST", "proposals", {
      token: trainer.token,
      body: {
        athlete_id: athlete.userId,
        created_by: trainer.userId,
        source: "trainer",
        op: "cancel",
        payload: { reason: "rls-test" },
      },
    });
    assert.equal(insert.ok, true, `Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`);
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      // Ersteller darf nur löschen, solange status='open' — vor dem Löschen
      // sicherheitshalber zurücksetzen (der Test setzt es weiter unten auf
      // 'accepted'), sonst greift die Delete-Policy nicht mehr.
      const reset = await rest("PATCH", `proposals?id=eq.${id}`, {
        token: athlete.token,
        body: { status: "open" },
      });
      if (!reset.ok)
        throw new Error(`proposals-Testzeile ${id}: Status-Reset auf 'open' fehlgeschlagen`);
      const del = await rest("DELETE", `proposals?id=eq.${id}`, { token: trainer.token });
      if (!del.ok || del.data.length !== 1)
        throw new Error(`proposals-Testzeile ${id} nicht gelöscht`);
    });

    // Athlet sieht ihn (Beteiligte lesen).
    const athleteRead = await rest("GET", `proposals?id=eq.${id}`, { token: athlete.token });
    assert.equal(
      athleteRead.data?.length,
      1,
      "Athlet sieht den vom Trainer erstellten Vorschlag nicht"
    );

    // Athlet entscheidet — erlaubt (Spalten-Härtung: status/decided_at).
    const decide = await rest("PATCH", `proposals?id=eq.${id}`, {
      token: athlete.token,
      body: { status: "accepted", decided_at: new Date().toISOString() },
    });
    assert.equal(decide.ok, true);
    assert.equal(decide.data?.[0]?.status, "accepted");

    // Trainer versucht, die Athleten-Entscheidung zu überschreiben — RLS
    // ("proposals: Athlet entscheidet", athlete_id = auth.uid()) blockt,
    // erkennbar an 0 betroffenen Zeilen (kein harter Fehler, nur kein Match).
    const override = await rest("PATCH", `proposals?id=eq.${id}`, {
      token: trainer.token,
      body: { status: "rejected" },
    });
    assert.equal(
      override.data?.length ?? 0,
      0,
      "Trainer konnte die Athleten-Entscheidung überschreiben — RLS-Policy 'proposals: Athlet entscheidet' greift nicht"
    );
  });

  test("proposals: Trainer kann für eine nicht existierende/nicht gecoachte athlete_id keinen Vorschlag anlegen", async () => {
    // WICHTIG: hier NICHT trainer.userId als "fremde" athlete_id verwenden —
    // die proposals-INSERT-Policy hat (anders als trainer_view_prefs) das
    // ODER "athlete_id = auth.uid()", das beim eigenen Trainer-Uid trivial
    // durchgeht (genau dieser Fehler ist beim ersten Lauf dieser Testdatei
    // passiert und hat kurzzeitig eine echte Zeile angelegt, s. Cleanup-
    // Historie). Stattdessen eine syntaktisch gültige, aber nicht
    // existierende UUID — sowohl is_coach_of() als auch der FK schlagen
    // dann fehl, das mit-check kommt so oder so nie durch.
    const insert = await rest("POST", "proposals", {
      token: trainer.token,
      body: {
        athlete_id: "00000000-0000-0000-0000-000000000000",
        created_by: trainer.userId,
        source: "trainer",
        op: "cancel",
        payload: {},
      },
    });
    assert.equal(insert.ok, false, "Insert für nicht-gecoachte athlete_id hätte scheitern müssen");
  });

  // --- 4. trainer_view_prefs ----------------------------------------------

  test("trainer_view_prefs: nur der zugehörige Trainer liest/schreibt seine Zeile", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const TEST_CATEGORIES = ["rls-test-kategorie"];
    const upsert = await rest("POST", "trainer_view_prefs", {
      token: trainer.token,
      prefer: "return=representation,resolution=merge-duplicates",
      body: { trainer_id: trainer.userId, athlete_id: athlete.userId, categories: TEST_CATEGORIES },
    });
    assert.equal(upsert.ok, true, `Upsert fehlgeschlagen: ${JSON.stringify(upsert.data)}`);
    cleanupTasks.push(async () => {
      if (originalViewPrefs !== null) {
        const restore = await rest(
          "PATCH",
          `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}`,
          {
            token: trainer.token,
            body: { categories: originalViewPrefs },
          }
        );
        if (!restore.ok)
          throw new Error("trainer_view_prefs: Originalwert nicht wiederhergestellt");
      } else {
        const del = await rest(
          "DELETE",
          `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}`,
          {
            token: trainer.token,
          }
        );
        if (!del.ok) throw new Error("trainer_view_prefs-Testzeile nicht gelöscht");
      }
    });

    const trainerRead = await rest(
      "GET",
      `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}`,
      { token: trainer.token }
    );
    assert.equal(trainerRead.data?.[0]?.categories?.[0], "rls-test-kategorie");

    // Athlet (keine Trainer-Rolle) darf weder lesen noch schreiben.
    const athleteRead = await rest(
      "GET",
      `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}`,
      { token: athlete.token }
    );
    assert.deepEqual(
      athleteRead.data,
      [],
      "Athlet darf trainer_view_prefs nicht lesen (RLS: trainer_id = auth.uid())"
    );

    const athleteWrite = await rest("POST", "trainer_view_prefs", {
      token: athlete.token,
      prefer: "return=representation,resolution=merge-duplicates",
      body: { trainer_id: trainer.userId, athlete_id: athlete.userId, categories: ["hack"] },
    });
    assert.equal(
      athleteWrite.ok,
      false,
      "Athlet konnte trainer_view_prefs schreiben — RLS greift nicht"
    );

    // anon: kein GRANT auf der Tabelle überhaupt.
    const anonRead = await rest(
      "GET",
      `trainer_view_prefs?trainer_id=eq.${trainer.userId}&athlete_id=eq.${athlete.userId}`,
      { token: null }
    );
    assert.equal(anonRead.ok, false, "anon darf trainer_view_prefs nicht lesen (kein GRANT)");
  });

  test("trainer_view_prefs: Trainer kann keine Zeile für eine nicht gecoachte athlete_id anlegen", async () => {
    const upsert = await rest("POST", "trainer_view_prefs", {
      token: trainer.token,
      prefer: "return=representation,resolution=merge-duplicates",
      // trainer-tests eigene profile-id ist keine von ihm gecoachte athlete_id.
      body: { trainer_id: trainer.userId, athlete_id: trainer.userId, categories: ["rls-test"] },
    });
    assert.equal(upsert.ok, false, "Upsert für nicht-gecoachte athlete_id hätte scheitern müssen");
  });

  // --- 5. ftp_history (0009) ----------------------------------------------
  // Verifikation/Dry-Run der neuen Migration 0009_ftp_history.sql — kein
  // eigener Bericht nötig, dieser Testlauf IST die Verifikation.

  const FTP_SENTINEL_DATE = "1901-01-01"; // real unbenutztes Datum, kollisionsfrei

  test("ftp_history: Athlet legt eigenen Eintrag an, anon sieht ihn nicht (kein GRANT)", async () => {
    const insert = await rest("POST", "ftp_history", {
      token: athlete.token,
      body: { profile_id: athlete.userId, ftp_watt: 199, valid_from: FTP_SENTINEL_DATE },
    });
    assert.equal(insert.ok, true, `Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`);
    assert.equal(insert.data[0].source, "ramp-test", "Default für source sollte 'ramp-test' sein");
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `ftp_history?profile_id=eq.${athlete.userId}&valid_from=eq.${FTP_SENTINEL_DATE}`,
        { token: athlete.token }
      );
      if (!del.ok)
        throw new Error(
          `ftp_history-Testzeile (${FTP_SENTINEL_DATE}) nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });

    const anonRead = await rest(
      "GET",
      `ftp_history?profile_id=eq.${athlete.userId}&valid_from=eq.${FTP_SENTINEL_DATE}`,
      { token: null }
    );
    assert.equal(anonRead.ok, false, "anon darf ftp_history nicht lesen (kein GRANT)");
  });

  test("ftp_history: zweiter Eintrag für denselben Tag scheitert am unique-Constraint", async () => {
    const dup = await rest("POST", "ftp_history", {
      token: athlete.token,
      body: { profile_id: athlete.userId, ftp_watt: 200, valid_from: FTP_SENTINEL_DATE },
    });
    assert.equal(
      dup.ok,
      false,
      "Doppelter valid_from-Eintrag hätte am unique-Constraint scheitern müssen"
    );
  });

  test("ftp_history: ftp_watt <= 0 scheitert am Check-Constraint", async () => {
    const bad = await rest("POST", "ftp_history", {
      token: athlete.token,
      body: { profile_id: athlete.userId, ftp_watt: 0, valid_from: "1901-01-02" },
    });
    assert.equal(bad.ok, false, "ftp_watt=0 hätte am Check-Constraint scheitern müssen");
  });

  test("ftp_history: unbekannter source-Wert scheitert am Check-Constraint", async () => {
    const bad = await rest("POST", "ftp_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        ftp_watt: 199,
        valid_from: "1901-01-03",
        source: "geschaetzt",
      },
    });
    assert.equal(
      bad.ok,
      false,
      "source='geschaetzt' (falscher Wert) hätte scheitern müssen — erlaubt ist nur 'schaetzung'"
    );
  });

  test("ftp_history: Trainer liest mit, kann aber nicht für den Athleten schreiben", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest(
      "GET",
      `ftp_history?profile_id=eq.${athlete.userId}&valid_from=eq.${FTP_SENTINEL_DATE}`,
      { token: trainer.token }
    );
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data.length,
      1,
      "Trainer sollte den Eintrag seines Athleten lesen können (is_coach_of)"
    );
    assert.equal(trainerRead.data[0].ftp_watt, 199);

    const trainerWrite = await rest("POST", "ftp_history", {
      token: trainer.token,
      body: { profile_id: athlete.userId, ftp_watt: 250, valid_from: "1901-01-04" },
    });
    assert.equal(
      trainerWrite.ok,
      false,
      "Trainer konnte für den Athleten schreiben — es gibt bewusst keine Insert-Policy dafür"
    );
  });

  test("ftp_history: Athlet kann keinen Eintrag für eine fremde profile_id anlegen", async () => {
    const insert = await rest("POST", "ftp_history", {
      token: athlete.token,
      body: { profile_id: trainer.userId, ftp_watt: 199, valid_from: "1901-01-05" },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  // --- 6. session_formats + athlete_formats (0014, D1/D2) -----------------
  // Verifikation/Dry-Run der neuen Migration 0014_session_formats.sql.
  // athlete_formats hat KEIN date-artiges Feld für einen kollisionssicheren
  // Sentinel-Wert wie FTP_SENTINEL_DATE (unique ist nur (profile_id,
  // format_id)) — die destruktiven Insert/Delete-Tests prüfen deshalb
  // zuerst, ob für (athlete, 'sprint-accessory') bereits eine echte Zeile
  // existiert (z. B. weil die L7-Startbelegung inzwischen über die
  // Familienauswahl gesetzt wurde), und überspringen sich einzeln statt
  // eine echte Athleten-Entscheidung zu überschreiben/zu löschen.

  test("session_formats: von allen Rollen lesbar (öffentlicher Katalog, E1)", async () => {
    for (const [label, token] of [
      ["anon", null],
      ["Athlet", athlete.token],
      ["Trainer", trainer.token],
    ]) {
      const read = await rest(
        "GET",
        "session_formats?select=id,label,target_system,currency,evidence_grade,block_targets",
        { token }
      );
      assert.equal(read.ok, true, `${label} sollte session_formats lesen können`);
      assert.ok(
        read.data.length >= 6,
        `${label}: erwartet mind. 6 Startformate (L2-L6), erhalten ${read.data.length}`
      );
    }
  });

  test("session_formats: weder Athlet noch Trainer dürfen schreiben (nur Admin)", async () => {
    const athleteWrite = await rest("POST", "session_formats", {
      token: athlete.token,
      body: {
        id: "rls-test-format",
        label: "RLS-Test",
        target_system: "schwelle",
        currency: "zone-time",
        evidence_grade: "coaching-konsens",
        axes: {},
      },
    });
    assert.equal(
      athleteWrite.ok,
      false,
      "Athlet konnte session_formats schreiben — sollte nur Admin dürfen"
    );

    // PATCH ohne RLS-Match liefert HTTP 200 mit 0 Zeilen, keinen harten
    // Fehler (s. proposals-Block oben) — deshalb data.length prüfen, nicht .ok.
    const trainerWrite = await rest("PATCH", "session_formats?id=eq.sweetspot-long", {
      token: trainer.token,
      body: { label: "Manipuliert" },
    });
    assert.equal(
      trainerWrite.data?.length ?? 0,
      0,
      "Trainer konnte session_formats ändern — sollte nur Admin dürfen"
    );
  });

  test("athlete_formats: unbekannte format_id scheitert am FK-Constraint (kollisionsfrei, keine echten Daten betroffen)", async () => {
    const bad = await rest("POST", "athlete_formats", {
      token: athlete.token,
      body: { profile_id: athlete.userId, format_id: "nicht-vorhanden-rls-test" },
    });
    assert.equal(
      bad.ok,
      false,
      "format_id ohne Katalogeintrag hätte am FK-Constraint scheitern müssen"
    );
  });

  test("athlete_formats: anon sieht nichts (kein GRANT), Athlet+Trainer je nach RLS", async (t) => {
    const existing = await rest(
      "GET",
      `athlete_formats?profile_id=eq.${athlete.userId}&format_id=eq.sprint-accessory`,
      { token: athlete.token }
    );
    if (!existing.ok)
      return t.skip(
        "athlete_formats nicht lesbar — Migration 0014 vermutlich noch nicht eingespielt"
      );
    if (existing.data.length) {
      return t.skip(
        "bereits eine echte athlete_formats-Zeile für sprint-accessory vorhanden — destruktiver Test übersprungen, um echte Athletenentscheidung nicht anzufassen"
      );
    }

    const insert = await rest("POST", "athlete_formats", {
      token: athlete.token,
      body: { profile_id: athlete.userId, format_id: "sprint-accessory", active: true },
    });
    assert.equal(insert.ok, true, `Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`);
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `athlete_formats?profile_id=eq.${athlete.userId}&format_id=eq.sprint-accessory`,
        { token: athlete.token }
      );
      if (!del.ok)
        throw new Error(
          `athlete_formats-Testzeile (sprint-accessory) nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });

    const anonRead = await rest(
      "GET",
      `athlete_formats?profile_id=eq.${athlete.userId}&format_id=eq.sprint-accessory`,
      { token: null }
    );
    assert.equal(anonRead.ok, false, "anon darf athlete_formats nicht lesen (kein GRANT)");

    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest(
      "GET",
      `athlete_formats?profile_id=eq.${athlete.userId}&format_id=eq.sprint-accessory`,
      { token: trainer.token }
    );
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data.length,
      1,
      "Trainer sollte die Formatzuordnung seines Athleten lesen können (is_coach_of)"
    );

    // PATCH ohne RLS-Match liefert HTTP 200 mit 0 Zeilen (s. Kommentar beim
    // session_formats-Admin-Test oben) — data.length prüfen, nicht .ok.
    const trainerWrite = await rest(
      "PATCH",
      `athlete_formats?profile_id=eq.${athlete.userId}&format_id=eq.sprint-accessory`,
      {
        token: trainer.token,
        body: { active: false },
      }
    );
    assert.equal(
      trainerWrite.data?.length ?? 0,
      0,
      "Trainer konnte athlete_formats für den Athleten ändern — es gibt bewusst keine Update-Policy dafür"
    );
  });

  test("athlete_formats: Athlet kann keine Zeile für eine fremde profile_id anlegen", async () => {
    const insert = await rest("POST", "athlete_formats", {
      token: athlete.token,
      body: { profile_id: trainer.userId, format_id: "sprint-accessory" },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  // --- 7. ladder_history (0015, D2) ----------------------------------------
  // Verifikation/Dry-Run der neuen Migration 0015_ladder_history.sql —
  // wie ftp_history: valid_from als kollisionsfreier Sentinel, hier
  // zusätzlich mit format_id in den unique-Constraint einbezogen.

  const LADDER_SENTINEL_DATE = "1901-02-01";

  test("ladder_history: Athlet legt eigenen Eintrag an, anon sieht ihn nicht (kein GRANT)", async () => {
    const insert = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        format_id: "sweetspot-long",
        step: 1,
        valid_from: LADDER_SENTINEL_DATE,
        reason: "manual",
      },
    });
    assert.equal(insert.ok, true, `Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`);
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `ladder_history?profile_id=eq.${athlete.userId}&format_id=eq.sweetspot-long&valid_from=eq.${LADDER_SENTINEL_DATE}`,
        { token: athlete.token }
      );
      if (!del.ok)
        throw new Error(
          `ladder_history-Testzeile (${LADDER_SENTINEL_DATE}) nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });

    const anonRead = await rest(
      "GET",
      `ladder_history?profile_id=eq.${athlete.userId}&format_id=eq.sweetspot-long&valid_from=eq.${LADDER_SENTINEL_DATE}`,
      { token: null }
    );
    assert.equal(anonRead.ok, false, "anon darf ladder_history nicht lesen (kein GRANT)");
  });

  test("ladder_history: zweiter Eintrag für dasselbe Format+Datum scheitert am unique-Constraint", async () => {
    const dup = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        format_id: "sweetspot-long",
        step: 2,
        valid_from: LADDER_SENTINEL_DATE,
        reason: "manual",
      },
    });
    assert.equal(
      dup.ok,
      false,
      "Doppelter (format_id,valid_from)-Eintrag hätte am unique-Constraint scheitern müssen"
    );
  });

  test("ladder_history: step <= 0 scheitert am Check-Constraint", async () => {
    const bad = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        format_id: "sweetspot-long",
        step: 0,
        valid_from: "1901-02-02",
        reason: "manual",
      },
    });
    assert.equal(bad.ok, false, "step=0 hätte am Check-Constraint scheitern müssen");
  });

  test("ladder_history: unbekannter reason-Wert scheitert am Check-Constraint", async () => {
    const bad = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        format_id: "sweetspot-long",
        step: 1,
        valid_from: "1901-02-03",
        reason: "sonstwas",
      },
    });
    assert.equal(bad.ok, false, "reason='sonstwas' (falscher Wert) hätte scheitern müssen");
  });

  test("ladder_history: unbekannte format_id scheitert am FK-Constraint", async () => {
    const bad = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        format_id: "nicht-vorhanden-rls-test",
        step: 1,
        valid_from: "1901-02-04",
        reason: "manual",
      },
    });
    assert.equal(
      bad.ok,
      false,
      "format_id ohne Katalogeintrag hätte am FK-Constraint scheitern müssen"
    );
  });

  test("ladder_history: Trainer liest mit, kann aber nicht für den Athleten schreiben", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest(
      "GET",
      `ladder_history?profile_id=eq.${athlete.userId}&format_id=eq.sweetspot-long&valid_from=eq.${LADDER_SENTINEL_DATE}`,
      { token: trainer.token }
    );
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data.length,
      1,
      "Trainer sollte den Eintrag seines Athleten lesen können (is_coach_of)"
    );

    const trainerWrite = await rest("POST", "ladder_history", {
      token: trainer.token,
      body: {
        profile_id: athlete.userId,
        format_id: "sweetspot-long",
        step: 3,
        valid_from: "1901-02-05",
        reason: "manual",
      },
    });
    assert.equal(
      trainerWrite.ok,
      false,
      "Trainer konnte für den Athleten schreiben — es gibt bewusst keine Insert-Policy dafür"
    );
  });

  test("ladder_history: Athlet kann keinen Eintrag für eine fremde profile_id anlegen", async () => {
    const insert = await rest("POST", "ladder_history", {
      token: athlete.token,
      body: {
        profile_id: trainer.userId,
        format_id: "sweetspot-long",
        step: 1,
        valid_from: "1901-02-06",
        reason: "manual",
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  // --- 8. intervals_credentials (0019) -------------------------------------
  // Verifikation der neuen Migration 0019_intervals_credentials.sql. Anders
  // als ftp_history/ladder_history KEIN Coach-Lesezugriff (der Key gehört
  // niemandem außer dem Athleten selbst) — genau das ist hier der wichtige
  // Negativtest, nicht nur "Trainer schreibt nicht". profile_id ist
  // Primärschlüssel (eine Zeile je Athlet, kein Sentinel-Datum möglich) —
  // Original wird deshalb wie bei trainer_view_prefs gesichert/wiederhergestellt,
  // um eine ggf. bereits real hinterlegte Zeile nicht zu zerstören.

  test("intervals_credentials: Athlet legt eigene Zeile an, anon sieht sie nicht (kein GRANT)", async () => {
    const upsert = await rest("POST", "intervals_credentials", {
      token: athlete.token,
      prefer: "return=representation,resolution=merge-duplicates",
      body: {
        profile_id: athlete.userId,
        api_key: "rls-test-key",
        intervals_athlete_id: "i-rls-test",
      },
    });
    assert.equal(upsert.ok, true, `Upsert fehlgeschlagen: ${JSON.stringify(upsert.data)}`);
    cleanupTasks.push(async () => {
      if (originalIntervalsCredentials) {
        const restore = await rest(
          "PATCH",
          `intervals_credentials?profile_id=eq.${athlete.userId}`,
          {
            token: athlete.token,
            body: {
              api_key: originalIntervalsCredentials.api_key,
              intervals_athlete_id: originalIntervalsCredentials.intervals_athlete_id,
            },
          }
        );
        if (!restore.ok)
          throw new Error("intervals_credentials: Originalwert nicht wiederhergestellt");
      } else {
        const del = await rest("DELETE", `intervals_credentials?profile_id=eq.${athlete.userId}`, {
          token: athlete.token,
        });
        if (!del.ok) throw new Error("intervals_credentials-Testzeile nicht gelöscht");
      }
    });

    const anonRead = await rest("GET", `intervals_credentials?profile_id=eq.${athlete.userId}`, {
      token: null,
    });
    assert.equal(anonRead.ok, false, "anon darf intervals_credentials nicht lesen (kein GRANT)");
  });

  test("intervals_credentials: Trainer darf die Zeile seines Athleten NICHT lesen (kein Coach-Zugriff, anders als ftp_history)", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest("GET", `intervals_credentials?profile_id=eq.${athlete.userId}`, {
      token: trainer.token,
    });
    assert.deepEqual(
      trainerRead.data,
      [],
      "Trainer sieht die intervals_credentials-Zeile seines Athleten — RLS zu weit gefasst"
    );
  });

  test("intervals_credentials: Athlet kann keine Zeile für eine fremde profile_id anlegen", async () => {
    const insert = await rest("POST", "intervals_credentials", {
      token: athlete.token,
      body: {
        profile_id: trainer.userId,
        api_key: "rls-test-key",
        intervals_athlete_id: "i-rls-test",
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  // --- 9. athlete_sync_config (0023, Fahrplan 7 CRED1) -------------------
  // Verifikation der neuen Migration 0023_athlete_sync_config.sql. Gleiche
  // Sensibilität wie intervals_credentials (Abschnitt 8): KEIN Coach-
  // Lesezugriff, kein anon-GRANT. Zusätzlich hier geprüft: die
  // numeric(5,2)/(6,2)-Rundung des Standorts serverseitig (Datenschutz-
  // Schranke aus CRED1), und dass eine eingeloggte Person keine admin-Zeile
  // (athlete_key statt profile_id) anlegen kann. profile_id ist unique
  // (eine Zeile je Athlet) — Original wie bei intervals_credentials
  // sichern/wiederherstellen, um eine aus der Bestandsübernahme entstandene
  // echte Zeile nicht zu zerstören.

  test("athlete_sync_config: Athlet schreibt eigene Zeile, Standort wird auf 2 Nachkommastellen gerundet, anon sieht nichts", async () => {
    const upsert = await rest("POST", "athlete_sync_config?on_conflict=profile_id", {
      token: athlete.token,
      prefer: "return=representation,resolution=merge-duplicates",
      body: { profile_id: athlete.userId, weather_lat: 52.51234, weather_lon: 13.40891 },
    });
    assert.equal(upsert.ok, true, `Upsert fehlgeschlagen: ${JSON.stringify(upsert.data)}`);
    cleanupTasks.push(async () => {
      if (originalSyncConfig) {
        const restore = await rest("PATCH", `athlete_sync_config?profile_id=eq.${athlete.userId}`, {
          token: athlete.token,
          body: {
            intervals_api_key: originalSyncConfig.intervals_api_key,
            intervals_athlete_id: originalSyncConfig.intervals_athlete_id,
            weather_lat: originalSyncConfig.weather_lat,
            weather_lon: originalSyncConfig.weather_lon,
          },
        });
        if (!restore.ok)
          throw new Error("athlete_sync_config: Originalwert nicht wiederhergestellt");
      } else {
        const del = await rest("DELETE", `athlete_sync_config?profile_id=eq.${athlete.userId}`, {
          token: athlete.token,
        });
        if (!del.ok) throw new Error("athlete_sync_config-Testzeile nicht gelöscht");
      }
    });

    const readBack = await rest(
      "GET",
      `athlete_sync_config?profile_id=eq.${athlete.userId}&select=weather_lat,weather_lon`,
      { token: athlete.token }
    );
    assert.equal(readBack.ok, true);
    assert.equal(
      Number(readBack.data[0].weather_lat),
      52.51,
      "weather_lat serverseitig nicht auf 2 Nachkommastellen gerundet (numeric(5,2))"
    );
    assert.equal(
      Number(readBack.data[0].weather_lon),
      13.41,
      "weather_lon serverseitig nicht auf 2 Nachkommastellen gerundet (numeric(6,2))"
    );

    const anonRead = await rest("GET", `athlete_sync_config?profile_id=eq.${athlete.userId}`, {
      token: null,
    });
    assert.equal(anonRead.ok, false, "anon darf athlete_sync_config nicht lesen (kein GRANT)");
  });

  test("athlete_sync_config: Athlet kann keine Zeile für eine fremde profile_id anlegen", async () => {
    const insert = await rest("POST", "athlete_sync_config", {
      token: athlete.token,
      body: {
        profile_id: trainer.userId,
        intervals_api_key: "rls-test",
        intervals_athlete_id: "i-rls-test",
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der RLS-Policy scheitern müssen"
    );
  });

  test("athlete_sync_config: eingeloggte Person kann keine admin-Zeile (athlete_key statt profile_id) anlegen", async () => {
    const insert = await rest("POST", "athlete_sync_config", {
      token: athlete.token,
      body: {
        athlete_key: "athlete999",
        intervals_api_key: "rls-test",
        intervals_athlete_id: "i-rls-test",
      },
    });
    assert.equal(
      insert.ok,
      false,
      "athlete_key-Zeile hätte an der RLS with-check-Policy (profile_id = auth.uid()) scheitern müssen"
    );
  });

  test("athlete_sync_config: Trainer darf die Zeile seines Athleten NICHT lesen (kein Coach-Zugriff, wie intervals_credentials)", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerRead = await rest("GET", `athlete_sync_config?profile_id=eq.${athlete.userId}`, {
      token: trainer.token,
    });
    assert.deepEqual(
      trainerRead.data,
      [],
      "Trainer sieht die athlete_sync_config-Zeile seines Athleten — RLS zu weit gefasst"
    );
  });

  // --- 10. training_plans (0028, Fahrplan 8 E1) -------------------------
  // Verifikation der neuen Migration 0028_training_plans.sql. training_plans
  // hat KEINEN kollisionssicheren Sentinel-Schlüssel (id = gen_random_uuid,
  // der partielle Unique-Index greift auf athlete_id WHERE is_active) —
  // deshalb: (a) planTableReady prüft, ob die Migration überhaupt
  // eingespielt ist, (b) planActiveAlready überspringt die Tests, die eine
  // AKTIVE Zeile anlegen, falls Athlet 1 ab E6 schon einen echten aktiven
  // Plan trägt. Jede Testzeile wird über ihre id im Cleanup gelöscht;
  // aktiv angelegte Zeilen werden noch IM Test auf is_active=false gesetzt,
  // damit spätere Tests im selben Lauf nicht am Unique-Index scheitern.
  //
  // Wichtig hier (anders als plan_cards, 0011): der Trainer darf für seinen
  // Athleten NICHT nur updaten, sondern eine Plan-Zeile ANLEGEN
  // (Entscheidung 19 — canWriteForAthlete deckt das ab). Das ist der
  // zentrale Positiv-Test unten.
  //
  // Seit Migration 0038 (Fahrplan 14 E4) trägt jede Zeile zusätzlich
  // `sport` ('ride'/'run'/'swim', Default 'ride') und der partielle
  // Unique-Index sitzt auf (athlete_id, sport) statt (athlete_id) allein —
  // ein Athlet kann also einen aktiven Rad- UND Laufplan gleichzeitig
  // tragen. `planBody()` setzt kein `sport` (nutzt den DB-Default), Tests
  // die das prüfen, setzen es explizit.

  const planSkip = () =>
    !planTableReady
      ? "training_plans nicht lesbar — Migration 0028 vermutlich noch nicht eingespielt"
      : false;
  const planActiveSkip = () =>
    planActiveAlready
      ? "Athlet 1 trägt bereits eine echte aktive training_plans-Zeile — Test, der eine aktive Zeile anlegt, übersprungen"
      : false;

  const planBody = (over = {}) => ({
    athlete_id: athlete.userId,
    created_by: athlete.userId,
    is_active: true,
    mode: "open",
    start_date: "1901-03-04", // real unbenutzte Sentinel-Daten (Montag)
    end_date: "1901-04-28",
    weeks: 8,
    model: "linear",
    focus: "allgemein",
    level: "einsteiger",
    training_weekdays: [2, 4, 6],
    weekly_hours: 6,
    indoor_share: 0.5,
    week_model: [],
    ...over,
  });

  /** Legt eine training_plans-Zeile an, registriert das Löschen im Cleanup
   *  und setzt sie sofort auf is_active=false zurück, wenn sie aktiv war —
   *  hält den partiellen Unique-Index für Folgetests frei. */
  async function insertPlanRow(token, over) {
    const insert = await rest("POST", "training_plans", { token, body: planBody(over) });
    assert.equal(
      insert.ok,
      true,
      `training_plans-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `training_plans?id=eq.${id}`, { token: athlete.token });
      if (!del.ok)
        throw new Error(
          `training_plans-Testzeile ${id} nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });
    if ((over?.is_active ?? true) === true) {
      const off = await rest("PATCH", `training_plans?id=eq.${id}`, {
        token,
        body: { is_active: false },
      });
      assert.equal(
        off.ok,
        true,
        `training_plans: is_active=false-Rücksetzung fehlgeschlagen (${id})`
      );
    }
    return id;
  }

  test("training_plans: Athlet legt eigene aktive Zeile an, liest sie, anon sieht nichts (kein GRANT)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (planActiveSkip()) return t.skip(planActiveSkip());

    const id = await insertPlanRow(athlete.token, {});

    const own = await rest("GET", `training_plans?id=eq.${id}&select=id,mode,model,week_model`, {
      token: athlete.token,
    });
    assert.equal(own.ok, true);
    assert.equal(own.data.length, 1, "Athlet liest die eigene training_plans-Zeile nicht");
    assert.deepEqual(own.data[0].week_model, [], "week_model sollte als leeres Array zurückkommen");

    const anonRead = await rest("GET", `training_plans?id=eq.${id}`, { token: null });
    assert.equal(anonRead.ok, false, "anon darf training_plans nicht lesen (kein GRANT)");
  });

  test("training_plans: Trainer legt eine Plan-Zeile für seinen Athleten an (Entscheidung 19 — anders als plan_cards/0011)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (!coachLinkOk) return t.skip(coachSkip());
    if (planActiveSkip()) return t.skip(planActiveSkip());

    // created_by = Trainer, athlete_id = sein Athlet. Muss durchgehen —
    // die for-all-Policy erlaubt is_coach_of() auch beim INSERT.
    const id = await insertPlanRow(trainer.token, { created_by: trainer.userId });

    const trainerRead = await rest("GET", `training_plans?id=eq.${id}&select=id,athlete_id`, {
      token: trainer.token,
    });
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data.length,
      1,
      "Trainer liest die von ihm angelegte Plan-Zeile seines Athleten nicht (is_coach_of)"
    );
  });

  test("training_plans: zweite aktive Zeile für denselben Athleten scheitert am partiellen Unique-Index", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (planActiveSkip()) return t.skip(planActiveSkip());

    // Zeile 1 aktiv anlegen und AKTIV lassen (nicht über insertPlanRow, das
    // würde sofort inaktiv setzen). Cleanup löscht sie.
    const first = await rest("POST", "training_plans", { token: athlete.token, body: planBody() });
    assert.equal(first.ok, true, `Insert Zeile 1 fehlgeschlagen: ${JSON.stringify(first.data)}`);
    const firstId = first.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `training_plans?id=eq.${firstId}`, { token: athlete.token });
      if (!del.ok) throw new Error(`training_plans-Testzeile ${firstId} nicht gelöscht`);
    });

    // Zeile 2 aktiv -> Unique-Verletzung ist bei INSERT ein echter Fehler.
    const second = await rest("POST", "training_plans", { token: athlete.token, body: planBody() });
    assert.equal(
      second.ok,
      false,
      "Zweite aktive training_plans-Zeile hätte am partiellen Unique-Index scheitern müssen"
    );
    if (second.ok && Array.isArray(second.data) && second.data[0]?.id) {
      const strayId = second.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `training_plans?id=eq.${strayId}`, { token: athlete.token });
      });
    }

    // Zeile 1 inaktiv setzen -> jetzt ist eine neue aktive Zeile wieder ok
    // (beweist: partieller Index, keine harte "eine Zeile je Athlet"-Grenze).
    const off = await rest("PATCH", `training_plans?id=eq.${firstId}`, {
      token: athlete.token,
      body: { is_active: false },
    });
    assert.equal(off.ok, true);
    const third = await insertPlanRow(athlete.token, {});
    assert.ok(third, "Nach is_active=false auf Zeile 1 sollte eine neue aktive Zeile durchgehen");
  });

  test("training_plans: zwei aktive Zeilen desselben Athleten mit verschiedenem sport gehen durch, gleicher sport scheitert weiter (Migration 0038, Fahrplan 14 E4)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (planActiveSkip()) return t.skip(planActiveSkip());

    // Radplan (sport default 'ride') aktiv anlegen und aktiv lassen.
    const ride = await rest("POST", "training_plans", { token: athlete.token, body: planBody() });
    assert.equal(ride.ok, true, `Insert Radplan fehlgeschlagen: ${JSON.stringify(ride.data)}`);
    const rideId = ride.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `training_plans?id=eq.${rideId}`, { token: athlete.token });
      if (!del.ok) throw new Error(`training_plans-Testzeile ${rideId} nicht gelöscht`);
    });

    // Laufplan (sport='run') GLEICHZEITIG aktiv -> muss jetzt durchgehen —
    // der neue Index sitzt auf (athlete_id, sport), nicht mehr (athlete_id)
    // allein.
    const run = await rest("POST", "training_plans", {
      token: athlete.token,
      body: planBody({ sport: "run" }),
    });
    assert.equal(
      run.ok,
      true,
      `Zwei aktive Pläne mit verschiedenem sport hätten durchgehen müssen: ${JSON.stringify(run.data)}`
    );
    const runId = run.data[0]?.id;
    if (runId) {
      cleanupTasks.push(async () => {
        const del = await rest("DELETE", `training_plans?id=eq.${runId}`, { token: athlete.token });
        if (!del.ok) throw new Error(`training_plans-Testzeile ${runId} nicht gelöscht`);
      });
    }

    // Ein ZWEITER aktiver Laufplan (gleicher sport wie oben) scheitert
    // weiter am Unique-Index — jetzt (athlete_id, sport) statt (athlete_id).
    const secondRun = await rest("POST", "training_plans", {
      token: athlete.token,
      body: planBody({ sport: "run" }),
    });
    assert.equal(
      secondRun.ok,
      false,
      "Zweite aktive Zeile mit gleichem sport hätte am Unique-Index scheitern müssen"
    );
    if (secondRun.ok && Array.isArray(secondRun.data) && secondRun.data[0]?.id) {
      const strayId = secondRun.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `training_plans?id=eq.${strayId}`, { token: athlete.token });
      });
    }

    // Beide aktiven Zeilen wieder inaktiv setzen, damit Folgetests im
    // selben Lauf nicht am Index scheitern.
    const offRide = await rest("PATCH", `training_plans?id=eq.${rideId}`, {
      token: athlete.token,
      body: { is_active: false },
    });
    assert.equal(offRide.ok, true);
    if (runId) {
      const offRun = await rest("PATCH", `training_plans?id=eq.${runId}`, {
        token: athlete.token,
        body: { is_active: false },
      });
      assert.equal(offRun.ok, true);
    }
  });

  test("training_plans: unbekannte Enum-Werte (mode/model/focus/level/sport) scheitern am CHECK", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    for (const bad of [
      { mode: "foo" },
      { model: "foo" },
      { focus: "foo" },
      { level: "foo" },
      { sport: "foo" },
    ]) {
      const res = await rest("POST", "training_plans", {
        token: athlete.token,
        body: planBody({ is_active: false, ...bad }),
      });
      assert.equal(
        res.ok,
        false,
        `training_plans: ${JSON.stringify(bad)} hätte am CHECK scheitern müssen`
      );
      if (res.ok && Array.isArray(res.data) && res.data[0]?.id) {
        const strayId = res.data[0].id;
        cleanupTasks.push(async () => {
          await rest("DELETE", `training_plans?id=eq.${strayId}`, { token: athlete.token });
        });
      }
    }
  });

  test("training_plans: Athlet kann keine Zeile für eine fremde athlete_id anlegen (RLS with check)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    // NICHT trainer.userId als "fremde" athlete_id — die Policy hat den
    // OR-Zweig public.is_coach_of(athlete_id), und in dashboard-dev zeigt
    // Trainer-STs coach_id zurück auf Stuhlsen, sodass is_coach_of(trainer)
    // für den Athleten wahr ist und der Insert per Policy erlaubt wäre
    // (derselbe Trap wie im proposals-Block oben). Stattdessen eine gültige,
    // aber nicht existierende UUID: athlete_id = auth.uid() falsch,
    // is_coach_of() falsch, is_admin() falsch UND der profiles-FK schlägt fehl.
    const insert = await rest("POST", "training_plans", {
      token: athlete.token,
      body: planBody({ is_active: false, athlete_id: "00000000-0000-0000-0000-000000000000" }),
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde athlete_id hätte an der RLS with-check-Policy / am FK scheitern müssen"
    );
  });

  test("training_plans: anon darf gar nicht lesen (kein GRANT)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    const anonRead = await rest("GET", "training_plans?select=id&limit=1", { token: null });
    assert.equal(anonRead.ok, false, "anon darf training_plans nicht lesen (kein GRANT)");
  });

  // --- training_plans.plan_group_id (0085, Fahrplan 44 E2) ---------------
  // Die Spalte ändert an der bestehenden for-all-Policy nichts: Rechte hängen
  // weiter nur an athlete_id. Drei Rollen: Athlet (eigene Zeile), Trainer
  // (Zeile seines Athleten), Fremder (weder Besitzer noch Coach noch Admin).

  test("training_plans.plan_group_id: Athlet schreibt und liest die Gruppe der eigenen Zeile; ohne Angabe bleibt sie null (0085)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    const groupId = randomUUID();
    const grouped = await insertPlanRow(athlete.token, {
      is_active: false,
      plan_group_id: groupId,
    });
    const plain = await insertPlanRow(athlete.token, { is_active: false });

    const read = await rest(
      "GET",
      `training_plans?id=in.(${grouped},${plain})&select=id,plan_group_id`,
      { token: athlete.token }
    );
    assert.equal(
      read.ok,
      true,
      `plan_group_id nicht lesbar — Migration 0085 eingespielt? ${JSON.stringify(read.data)}`
    );
    assert.equal(read.data.find((r) => r.id === grouped).plan_group_id, groupId);
    assert.equal(
      read.data.find((r) => r.id === plain).plan_group_id,
      null,
      "Zeile ohne Gruppe muss plan_group_id = null tragen (kein Default)"
    );
  });

  test("training_plans.plan_group_id: Trainer legt eine Zeile mit Gruppe für seinen Athleten an und liest sie (0085)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (!coachLinkOk) return t.skip(coachSkip());
    const groupId = randomUUID();
    const id = await insertPlanRow(trainer.token, {
      created_by: trainer.userId,
      is_active: false,
      plan_group_id: groupId,
    });
    const read = await rest(
      "GET",
      `training_plans?athlete_id=eq.${athlete.userId}&plan_group_id=eq.${groupId}&select=id`,
      { token: trainer.token }
    );
    assert.equal(read.ok, true);
    assert.deepEqual(
      read.data.map((r) => r.id),
      [id],
      "Trainer muss die Gruppe seines Athleten lesen (is_coach_of)"
    );
  });

  test("training_plans.plan_group_id: fremder Athlet sieht die Gruppe nicht und kann sie weder ändern noch für fremde athlete_id anlegen (0085)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    if (strangerSkip()) return t.skip(strangerSkip());
    const groupId = randomUUID();
    const id = await insertPlanRow(athlete.token, { is_active: false, plan_group_id: groupId });

    const read = await rest("GET", `training_plans?plan_group_id=eq.${groupId}&select=id`, {
      token: stranger.token,
    });
    assert.equal(read.ok, true);
    assert.equal(read.data.length, 0, "Fremder darf keine Zeile der Gruppe sehen (RLS)");

    const patch = await rest("PATCH", `training_plans?id=eq.${id}`, {
      token: stranger.token,
      body: { plan_group_id: randomUUID() },
    });
    assert.equal(
      patch.ok && patch.data.length > 0,
      false,
      "Fremder darf plan_group_id nicht ändern"
    );
    const after = await rest("GET", `training_plans?id=eq.${id}&select=plan_group_id`, {
      token: athlete.token,
    });
    assert.equal(
      after.data[0].plan_group_id,
      groupId,
      "plan_group_id der fremden Zeile blieb unverändert"
    );

    const insert = await rest("POST", "training_plans", {
      token: stranger.token,
      body: planBody({ is_active: false, plan_group_id: groupId }),
    });
    assert.equal(
      insert.ok,
      false,
      "Fremder darf keine Zeile mit athlete_id eines anderen Athleten in dessen Gruppe anlegen"
    );
  });

  test("training_plans.plan_group_id: anon kann die Spalte nicht lesen (kein GRANT, 0085)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    const anonRead = await rest("GET", "training_plans?select=plan_group_id&limit=1", {
      token: null,
    });
    assert.equal(anonRead.ok, false);
  });

  test("plan_cards: neue Spalte plan_id ist vorhanden und für Bestandskarten null (0028)", async (t) => {
    if (planSkip()) return t.skip(planSkip());
    const read = await rest(
      "GET",
      `plan_cards?athlete_id=eq.${athlete.userId}&select=id,plan_id&limit=5`,
      {
        token: athlete.token,
      }
    );
    assert.equal(
      read.ok,
      true,
      `plan_cards?select=plan_id fehlgeschlagen (Spalte fehlt?): ${JSON.stringify(read.data)}`
    );
    for (const row of read.data) {
      assert.equal("plan_id" in row, true, "plan_cards-Zeile führt die neue Spalte plan_id nicht");
      assert.equal(row.plan_id, null, "Bestandskarte sollte plan_id = null tragen");
    }
  });

  // --- 11. coach_exchanges (0034, Fahrplan 9 Etappe A) ------------------
  // Verifikation der neuen Migration 0034_coach_exchanges.sql. Sichtbarkeit
  // wie proposals/ftp_history (Athlet + Trainer lesen, is_coach_of), aber
  // bewusst KEIN öffentlicher Lesepfad (anders als proposals/0010 — die rohe
  // Claude-Antwort bleibt privat) und KEINE update-Policy. Anlegen darf nur
  // der Athlet für sich selbst (created_by = athlete_id = auth.uid()).
  // Kollisionsfreier Schlüssel: die id aus der Insert-Antwort, im Cleanup
  // per id gelöscht (kein Sentinel-Feld wie bei ftp_history nötig).

  const CX_PRESET = "general";
  const cxSkip = () =>
    !cxTableReady
      ? "coach_exchanges nicht lesbar — Migration 0034 vermutlich noch nicht eingespielt"
      : false;

  async function insertCoachExchangeRow(over = {}) {
    const insert = await rest("POST", "coach_exchanges", {
      token: athlete.token,
      body: {
        athlete_id: athlete.userId,
        created_by: athlete.userId,
        preset: CX_PRESET,
        raw_response: "rls-test — Text + JSON-Block",
        proposal_group_id: null,
        ...over,
      },
    });
    assert.equal(
      insert.ok,
      true,
      `coach_exchanges-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `coach_exchanges?id=eq.${id}`, { token: athlete.token });
      // Athlet hat die Zeile im Test evtl. schon selbst gelöscht -> 0 Treffer
      // ist hier ok, nur ein harter Fehler zählt als Rest.
      if (!del.ok)
        throw new Error(
          `coach_exchanges-Testzeile ${id} nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });
    return id;
  }

  test("coach_exchanges: Athlet legt eigene Zeile an und liest sie, anon sieht nichts (kein GRANT)", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    const id = await insertCoachExchangeRow();

    const ownRead = await rest("GET", `coach_exchanges?id=eq.${id}`, { token: athlete.token });
    assert.equal(ownRead.ok, true);
    assert.equal(ownRead.data.length, 1, "Athlet liest die eigene coach_exchanges-Zeile nicht");

    const anonRead = await rest("GET", `coach_exchanges?id=eq.${id}`, { token: null });
    assert.equal(anonRead.ok, false, "anon darf coach_exchanges nicht lesen (kein GRANT)");
  });

  test("coach_exchanges: Athlet kann keine Zeile für eine fremde athlete_id anlegen (WITH CHECK)", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    // Die INSERT-Policy hat KEINEN is_coach_of()-OR-Zweig (anders als
    // proposals) — trainer.userId als fremde athlete_id ist deshalb ein
    // sauberer WITH-CHECK-Fehlschlag (athlete_id = auth.uid() falsch); den
    // proposals-Trap ("athlete_id = auth.uid()"-ODER greift trivial) gibt es
    // hier nicht. INSERT wirft bei verletzter WITH-CHECK-Policy einen echten
    // 42501 -> .ok ist verlässlich.
    const insert = await rest("POST", "coach_exchanges", {
      token: athlete.token,
      body: {
        athlete_id: trainer.userId,
        created_by: athlete.userId,
        preset: CX_PRESET,
        raw_response: "rls-test fremd",
        proposal_group_id: null,
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde athlete_id hätte an der WITH-CHECK-Policy scheitern müssen"
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      const strayId = insert.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `coach_exchanges?id=eq.${strayId}`, { token: athlete.token });
      });
    }
  });

  test("coach_exchanges: unbekannter preset-Wert scheitert am Check-Constraint", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    const bad = await rest("POST", "coach_exchanges", {
      token: athlete.token,
      body: {
        athlete_id: athlete.userId,
        created_by: athlete.userId,
        preset: "sonstwas",
        raw_response: "rls-test",
        proposal_group_id: null,
      },
    });
    assert.equal(bad.ok, false, "preset='sonstwas' hätte am Check-Constraint scheitern müssen");
  });

  test("coach_exchanges: Trainer liest die Zeile seines Athleten, kann aber keine anlegen", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    if (!coachLinkOk) return t.skip(coachSkip());
    const id = await insertCoachExchangeRow({ raw_response: "rls-test trainer-read" });

    const trainerRead = await rest("GET", `coach_exchanges?id=eq.${id}`, { token: trainer.token });
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data.length,
      1,
      "Trainer sollte die coach_exchanges-Zeile seines Athleten lesen können (is_coach_of)"
    );

    // Trainer legt für seinen Athleten an -> WITH CHECK verlangt
    // athlete_id = auth.uid() UND created_by = auth.uid(), beim Trainer
    // nicht erfüllbar (es gibt bewusst keine Insert-Policy für ihn).
    const trainerInsert = await rest("POST", "coach_exchanges", {
      token: trainer.token,
      body: {
        athlete_id: athlete.userId,
        created_by: trainer.userId,
        preset: CX_PRESET,
        raw_response: "rls-test trainer-insert",
        proposal_group_id: null,
      },
    });
    assert.equal(
      trainerInsert.ok,
      false,
      "Trainer konnte eine coach_exchanges-Zeile anlegen — es gibt bewusst keine Insert-Policy dafür"
    );
    if (trainerInsert.ok && Array.isArray(trainerInsert.data) && trainerInsert.data[0]?.id) {
      const strayId = trainerInsert.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `coach_exchanges?id=eq.${strayId}`, { token: athlete.token });
      });
    }
  });

  test("coach_exchanges: Trainer kann die Zeile seines Athleten NICHT löschen, der Athlet schon", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    if (!coachLinkOk) return t.skip(coachSkip());
    const id = await insertCoachExchangeRow({ raw_response: "rls-test delete" });

    // Trainer-DELETE: RLS blendet die nicht "besessene" Zeile aus der
    // Trefferliste aus -> HTTP 200 mit data: [], KEIN Fehlerstatus (s.
    // Kopfkommentar der Datei). Deshalb data.length prüfen, nicht .ok.
    const trainerDel = await rest("DELETE", `coach_exchanges?id=eq.${id}`, {
      token: trainer.token,
    });
    assert.equal(
      trainerDel.data?.length ?? 0,
      0,
      "Trainer konnte die coach_exchanges-Zeile seines Athleten löschen — Delete-Policy (athlete_id = auth.uid()) greift nicht"
    );

    // Zeile ist noch da.
    const stillThere = await rest("GET", `coach_exchanges?id=eq.${id}`, { token: athlete.token });
    assert.equal(
      stillThere.data.length,
      1,
      "coach_exchanges-Zeile wurde vom Trainer-DELETE tatsächlich entfernt"
    );

    // Athlet löscht die eigene Zeile -> genau 1 Treffer.
    const athleteDel = await rest("DELETE", `coach_exchanges?id=eq.${id}`, {
      token: athlete.token,
    });
    assert.equal(athleteDel.ok, true);
    assert.equal(
      athleteDel.data.length,
      1,
      "Athlet konnte die eigene coach_exchanges-Zeile nicht löschen"
    );
  });

  test("coach_exchanges: anon darf gar nicht lesen (kein GRANT)", async (t) => {
    if (cxSkip()) return t.skip(cxSkip());
    const anonRead = await rest("GET", "coach_exchanges?select=id&limit=1", { token: null });
    assert.equal(anonRead.ok, false, "anon darf coach_exchanges nicht lesen (kein GRANT)");
  });

  // --- 12. profiles_own + has_password (0039, Fahrplan 17 E1) ------------
  // Verifikation der neuen Migration 0039_profile_basics.sql. Zentrale
  // Datenschutz-Nuance (V1): profiles' SELECT-Policy ist "using (true)" —
  // die neuen Spalten (gender/height_cm/weight_kg/hr_max/has_password/
  // updated_at) dürfen deshalb NICHT über die Basistabelle oder
  // profiles_visible lesbar sein, nur über die neue self-only View
  // profiles_own. has_password ist nirgends user-schreibbar, nur die
  // security-definer-RPC mark_password_set() darf es setzen (V2, seit
  // Migration 0042 statt eines Triggers auf auth.users — s. dort).

  test("profiles: die neuen Basisdaten-Spalten sind auch für den Eigentümer nicht über die Basistabelle lesbar (nur profiles_own)", async () => {
    const own = await rest(
      "GET",
      `profiles?id=eq.${athlete.userId}&select=id,gender,height_cm,weight_kg,hr_max,has_password`,
      { token: athlete.token }
    );
    assert.equal(
      own.ok,
      false,
      "profiles-Basistabelle darf die neuen Spalten nicht ausliefern, selbst für die eigene Zeile (kein Spalten-Grant, s. V1)"
    );
  });

  test("profiles_visible: führt keine der neuen Basisdaten-Spalten", async () => {
    const own = await rest("GET", "profiles_visible?select=*", { token: athlete.token });
    assert.equal(own.ok, true, `profiles_visible-Read fehlgeschlagen: ${JSON.stringify(own.data)}`);
    const row = own.data.find((r) => r.id === athlete.userId);
    assert.ok(row, "profiles_visible führt die eigene Zeile nicht");
    for (const col of [
      "gender",
      "height_cm",
      "weight_kg",
      "hr_max",
      "has_password",
      "birthdate",
      "resting_hr",
    ]) {
      assert.equal(
        col in row,
        false,
        `profiles_visible darf ${col} nicht führen (das wäre für ALLE Nutzer lesbar)`
      );
    }
  });

  test("profiles_own: Athlet sieht genau die eigene Zeile mit allen neuen Feldern", async () => {
    const own = await rest("GET", "profiles_own", { token: athlete.token });
    assert.equal(own.ok, true, `profiles_own-Read fehlgeschlagen: ${JSON.stringify(own.data)}`);
    assert.equal(
      own.data.length,
      1,
      "profiles_own zeigt dem Athleten mehr/weniger als die eigene Zeile"
    );
    const row = own.data[0];
    assert.equal(row.id, athlete.userId);
    for (const col of [
      "has_password",
      "birthdate",
      "resting_hr",
      "gender",
      "height_cm",
      "weight_kg",
      "hr_max",
      "updated_at",
      "has_indoor_trainer",
    ]) {
      assert.equal(col in row, true, `profiles_own muss ${col} führen`);
    }
  });

  test("profiles_own: anon bekommt nichts (kein GRANT)", async () => {
    const anonView = await rest("GET", "profiles_own?select=id", { token: null });
    assert.equal(anonView.ok, false, "anon darf profiles_own nicht lesen (kein GRANT)");
  });

  test("profiles_own: Trainer sieht dort NICHT die Zeile seines Athleten (self-only, keine Coach-Ausnahme)", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerView = await rest("GET", `profiles_own?id=eq.${athlete.userId}`, {
      token: trainer.token,
    });
    assert.equal(trainerView.ok, true);
    assert.deepEqual(
      trainerView.data,
      [],
      "profiles_own darf dem Trainer nicht die Zeile seines Athleten zeigen (id = auth.uid())"
    );
  });

  test("profiles: fremder PATCH auf die neuen Spalten scheitert (RLS 'eigenes Profil ändern', id = auth.uid())", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    // PATCH ohne RLS-Match liefert HTTP 200 mit 0 Zeilen, keinen harten
    // Fehler (s. Kopfkommentar der Datei) — data.length prüfen, nicht .ok.
    const foreignPatch = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: trainer.token,
      body: { gender: "divers", height_cm: 180 },
      prefer: "return=representation",
    });
    assert.equal(
      foreignPatch.data?.length ?? 0,
      0,
      "Trainer konnte die neuen Basisdaten-Spalten des Athleten schreiben — RLS 'eigenes Profil ändern' greift nicht"
    );
  });

  // --- 12b. profiles.has_indoor_trainer (0079, Fahrplan 32 E4) ------------
  // Wie hr_max/sex: Schreiben nur der Besitzer über die Basistabelle, Lesen nur
  // über die self-only View profiles_own. Trainer liest den Wert NICHT (kein
  // neuer Lesepfad, V4) — im Trainer-Fall gilt in der App null.

  test("profiles.has_indoor_trainer: Besitzer schreibt true/false/null und liest es über profiles_own zurück", async () => {
    const before = await rest("GET", "profiles_own?select=has_indoor_trainer", {
      token: athlete.token,
    });
    assert.equal(
      before.ok,
      true,
      `profiles_own-Read fehlgeschlagen: ${JSON.stringify(before.data)}`
    );
    const original = before.data[0]?.has_indoor_trainer ?? null;
    cleanupTasks.push(async () => {
      const restore = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { has_indoor_trainer: original },
        prefer: "return=minimal",
      });
      if (!restore.ok)
        throw new Error(`profiles.has_indoor_trainer nicht zurückgesetzt (Original: ${original})`);
    });

    for (const value of [true, false, null]) {
      const write = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { has_indoor_trainer: value },
        prefer: "return=minimal",
      });
      assert.equal(
        write.ok,
        true,
        `Besitzer konnte has_indoor_trainer=${value} nicht schreiben: ${JSON.stringify(write.data)}`
      );
      const read = await rest("GET", "profiles_own?select=has_indoor_trainer", {
        token: athlete.token,
      });
      assert.equal(read.ok, true);
      assert.equal(read.data.length, 1);
      assert.equal(
        read.data[0].has_indoor_trainer,
        value,
        `has_indoor_trainer=${value} kam nicht zurück`
      );
    }
  });

  test("profiles.has_indoor_trainer: nur boolean oder null (Text wird abgewiesen)", async () => {
    const bad = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { has_indoor_trainer: "vielleicht" },
      prefer: "return=minimal",
    });
    assert.equal(bad.ok, false, "has_indoor_trainer darf keinen Text annehmen");
  });

  test("profiles.has_indoor_trainer: fremder PATCH (Trainer) ändert nichts (RLS id = auth.uid())", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const foreign = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: trainer.token,
      body: { has_indoor_trainer: true },
      prefer: "return=representation",
    });
    assert.equal(
      foreign.data?.length ?? 0,
      0,
      "Trainer konnte has_indoor_trainer des Athleten schreiben — RLS 'eigenes Profil ändern' greift nicht"
    );
  });

  test("profiles.has_indoor_trainer: anon kann weder lesen noch schreiben", async () => {
    const read = await rest("GET", "profiles?select=has_indoor_trainer", { token: null });
    assert.equal(read.ok, false, "anon darf has_indoor_trainer nicht über die Basistabelle lesen");
    const viaOwn = await rest("GET", "profiles_own?select=has_indoor_trainer", { token: null });
    assert.equal(viaOwn.ok, false, "anon darf profiles_own nicht lesen (kein GRANT)");
    const write = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: null,
      body: { has_indoor_trainer: true },
      prefer: "return=minimal",
    });
    assert.equal(write.ok, false, "anon darf has_indoor_trainer nicht schreiben");
  });

  test("profiles.has_indoor_trainer: weder über die Basistabelle noch profiles_visible lesbar (auch nicht für den Trainer)", async (t) => {
    const base = await rest("GET", `profiles?id=eq.${athlete.userId}&select=has_indoor_trainer`, {
      token: athlete.token,
    });
    assert.equal(
      base.ok,
      false,
      "Basistabelle darf has_indoor_trainer nicht ausliefern (kein Spalten-Grant)"
    );
    const visible = await rest("GET", "profiles_visible?select=*", { token: athlete.token });
    assert.equal(visible.ok, true);
    for (const row of visible.data) {
      assert.equal(
        "has_indoor_trainer" in row,
        false,
        "profiles_visible darf has_indoor_trainer nicht führen"
      );
    }
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerVisible = await rest("GET", "profiles_visible?select=*", { token: trainer.token });
    assert.equal(trainerVisible.ok, true);
    for (const row of trainerVisible.data) {
      assert.equal(
        "has_indoor_trainer" in row,
        false,
        "Trainer darf has_indoor_trainer über profiles_visible nicht sehen"
      );
    }
  });

  test("profiles_own: has_password ist nicht direkt schreibbar (kein Grant, nur mark_password_set() darf setzen)", async () => {
    const patch = await rest("PATCH", `profiles_own?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { has_password: true },
    });
    assert.equal(
      patch.ok,
      false,
      "PATCH auf profiles_own mit has_password hätte an fehlendem UPDATE-Grant scheitern müssen"
    );
  });

  const HAS_SERVICE_ROLE = !!ENV.SUPABASE_SERVICE_ROLE_KEY;

  test("profiles: RPC mark_password_set() setzt has_password nur für die eigene Zeile (Migration 0042, ersetzt den auth.users-Trigger aus 0039)", async (t) => {
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — RPC-Test übersprungen");

    const authHeaders = {
      apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    };

    // Wirft KEINE echte Mail (generate_link liefert den Link nur im
    // Response-Body zurück, verschickt nichts — s. admin-api/invite.js
    // Kopfkommentar). GoTrue haengt selbst schon beim Einladen ein
    // zufaelliges Passwort an (Migration-0042-Befund) — für diesen Test
    // wird direkt danach EIN BEKANNTES Passwort per Admin-API gesetzt,
    // rein als Testsetup, nicht der zu prüfende Pfad.
    const testEmail = `rls-test-mark-password-${Date.now()}@example.com`;
    const testPassword = "rls-test-Passw0rd-9x!";
    const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ type: "invite", email: testEmail }),
    });
    const createdText = await created.text();
    let createdBody = null;
    try {
      createdBody = createdText ? JSON.parse(createdText) : null;
    } catch {
      createdBody = createdText;
    }
    assert.equal(
      created.ok,
      true,
      `admin/generate_link fehlgeschlagen: ${JSON.stringify(createdBody)}`
    );
    const testUserId = createdBody?.id;
    assert.ok(testUserId, `admin/generate_link lieferte keine id: ${JSON.stringify(createdBody)}`);

    cleanupTasks.push(async () => {
      // Cascade (profiles.id references auth.users(id) on delete cascade,
      // 0001) räumt die zugehörige profiles-Zeile mit auf.
      const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${testUserId}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (!del.ok)
        throw new Error(
          `Test-Account ${testUserId} (mark_password_set) nicht gelöscht: ${await del.text()}`
        );
    });

    // email_confirm: true noetig, damit der anschliessende Login klappt —
    // anders als der lokale Self-Host-Stack (GOTRUE_MAILER_AUTOCONFIRM)
    // bestaetigt dashboard-dev E-Mails nicht automatisch.
    const setPassword = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${testUserId}`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ password: testPassword, role: "authenticated", email_confirm: true }),
    });
    assert.equal(
      setPassword.ok,
      true,
      `admin-Passwort-Setup fehlgeschlagen: ${await setPassword.text()}`
    );

    const before = await rest("GET", `profiles?id=eq.${testUserId}&select=has_password`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      before.ok,
      true,
      `profiles-Read (service_role) fehlgeschlagen: ${JSON.stringify(before.data)}`
    );
    assert.equal(
      before.data?.[0]?.has_password,
      false,
      "has_password sollte vor dem RPC-Aufruf false sein (Default)"
    );

    const testUser = await signIn(testEmail, testPassword);
    const rpcRes = await rest("POST", "rpc/mark_password_set", { token: testUser.token, body: {} });
    assert.equal(
      rpcRes.ok,
      true,
      `mark_password_set() fehlgeschlagen: ${JSON.stringify(rpcRes.data)}`
    );

    const after = await rest("GET", `profiles?id=eq.${testUserId}&select=has_password`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(after.ok, true);
    assert.equal(
      after.data?.[0]?.has_password,
      true,
      "mark_password_set() hat has_password nicht auf true gesetzt"
    );

    // Gegenprobe: die Funktion darf NUR die eigene Zeile treffen (id =
    // auth.uid() in der security-definer-Funktion) — der eingeloggte
    // Athlet darf über denselben Aufruf nicht fremde Zeilen verändern.
    const athleteBefore = await rest(
      "GET",
      `profiles?id=eq.${athlete.userId}&select=has_password`,
      {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      }
    );
    const athleteRpc = await rest("POST", "rpc/mark_password_set", {
      token: testUser.token,
      body: {},
    });
    assert.equal(athleteRpc.ok, true);
    const athleteAfter = await rest("GET", `profiles?id=eq.${athlete.userId}&select=has_password`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      athleteAfter.data?.[0]?.has_password,
      athleteBefore.data?.[0]?.has_password,
      "mark_password_set() hat eine fremde Zeile (Stuhlsen) verändert — security-definer-Grenze verletzt"
    );
  });

  // --- Ausrüstung (0086, Fahrplan 35 E1) ---------------------------------
  // Alle fünf Tabellen gehören nur dem Athleten selbst (und Admin): KEIN
  // Coach-Zugriff. Nach außen gibt es nur equipment_public (Räder, 7 Spalten).

  const EQUIPMENT_TABLES = [
    "equipment",
    "equipment_intervals",
    "equipment_service_log",
    "equipment_service_items",
    "ride_equipment",
  ];
  const MIGRATION_0086_MISSING =
    "Migration 0086_equipment.sql nicht eingespielt — Test übersprungen";

  const isMissing = (res) => res.status === 404 || !!res.data?.message?.includes("does not exist");

  /** Legt eine Zeile an und merkt sie zum Aufräumen vor. */
  async function createRow(table, token, body, key = "id") {
    const res = await rest("POST", table, { token, body });
    assert.equal(res.ok, true, `Insert ${table} fehlgeschlagen: ${JSON.stringify(res.data)}`);
    const row = res.data[0];
    cleanupTasks.push(async () => {
      await rest("DELETE", `${table}?${key}=eq.${row[key]}`, { token });
    });
    return row;
  }

  test(
    "equipment (0086): Athlet schreibt selbst, Coach und anon sehen und ändern nichts",
    { skip: !HAS_CREDS },
    async (t) => {
      const probe = await rest("GET", "equipment?select=id&limit=1", { token: athlete.token });
      if (isMissing(probe)) return t.skip(MIGRATION_0086_MISSING);

      for (const table of [...EQUIPMENT_TABLES, "equipment_public"]) {
        const res = await rest("GET", table);
        assert.notEqual(res.status, 200, `anon sollte ${table} nicht lesen können`);
      }

      const own = athlete.userId;
      const bike = await createRow("equipment", athlete.token, {
        profile_id: own,
        name: "RLS Testrad",
        bike_type: "gravel",
        crank_length_mm: 172,
        chain_care: "oil",
        notes: "GEHEIME TESTNOTIZ",
      });
      const part = await createRow("equipment", athlete.token, {
        profile_id: own,
        kind: "part",
        part_type: "chain",
        parent_id: bike.id,
        name: "RLS Testkette",
      });
      const interval = await createRow("equipment_intervals", athlete.token, {
        profile_id: own,
        equipment_id: part.id,
        task: "lubricate",
        basis: "km",
        value: 200,
      });
      const log = await createRow("equipment_service_log", athlete.token, {
        profile_id: own,
        bike_id: bike.id,
        serviced_on: "2026-01-15",
        entry_kind: "care",
        cost_cents: 1234,
      });
      const item = await createRow("equipment_service_items", athlete.token, {
        profile_id: own,
        log_id: log.id,
        equipment_id: part.id,
        task: "lubricate",
        resets_interval_id: interval.id,
      });
      const rideKey = `rls-test-${randomUUID()}`;
      await createRow(
        "ride_equipment",
        athlete.token,
        { profile_id: own, ride_key: rideKey, equipment_id: bike.id },
        "ride_key"
      );

      const filters = {
        equipment: `id=eq.${part.id}`,
        equipment_intervals: `id=eq.${interval.id}`,
        equipment_service_log: `id=eq.${log.id}`,
        equipment_service_items: `id=eq.${item.id}`,
        ride_equipment: `ride_key=eq.${rideKey}`,
      };
      const patches = {
        equipment: { name: "hijack" },
        equipment_intervals: { value: 1 },
        equipment_service_log: { note: "hijack" },
        equipment_service_items: { task: "clean" },
        ride_equipment: { ride_key: "hijack" },
      };
      const others = [["Coach", trainer]];
      if (strangerUsable) others.push(["Fremder", stranger]);

      for (const [who, identity] of others) {
        if (testTrainerIsAdmin && who === "Coach") continue; // Admin darf per Vertrag alles
        for (const table of EQUIPMENT_TABLES) {
          const read = await rest("GET", `${table}?${filters[table]}`, { token: identity.token });
          assert.equal(read.data?.length ?? 0, 0, `${who} darf ${table} nicht lesen`);
          const patch = await rest("PATCH", `${table}?${filters[table]}`, {
            token: identity.token,
            body: patches[table],
          });
          assert.equal(patch.data?.length ?? 0, 0, `${who} darf ${table} nicht ändern`);
          const del = await rest("DELETE", `${table}?${filters[table]}`, { token: identity.token });
          assert.equal(del.data?.length ?? 0, 0, `${who} darf in ${table} nicht löschen`);
        }
        const insert = await rest("POST", "equipment", {
          token: identity.token,
          body: { profile_id: own, name: "untergeschoben", bike_type: "road" },
        });
        assert.equal(insert.ok, false, `${who} darf dem Athleten kein Rad anlegen`);
      }

      for (const table of EQUIPMENT_TABLES) {
        const read = await rest("GET", `${table}?${filters[table]}`, { token: athlete.token });
        assert.equal(read.data?.length, 1, `Zeile in ${table} sollte unverändert da sein`);
      }

      // Der Athlet selbst ändert und löscht: je Tabelle genau die eigene Zeile.
      const ownPatches = { ...patches, ride_equipment: { equipment_id: bike.id } };
      for (const table of [...EQUIPMENT_TABLES].reverse()) {
        const path = `${table}?${filters[table]}`;
        const patch = await rest("PATCH", path, { token: athlete.token, body: ownPatches[table] });
        assert.equal(
          patch.data?.length,
          1,
          `Athlet ändert ${table}: ${JSON.stringify(patch.data)}`
        );
        const del = await rest("DELETE", path, { token: athlete.token });
        assert.equal(del.data?.length, 1, `Athlet löscht in ${table}`);
      }
    }
  );

  test(
    "equipment_public (0086): nur Räder, ohne private Spalten, nicht beschreibbar",
    { skip: !HAS_CREDS },
    async (t) => {
      const probe = await rest("GET", "equipment?select=id&limit=1", { token: athlete.token });
      if (isMissing(probe)) return t.skip(MIGRATION_0086_MISSING);

      const own = athlete.userId;
      const bike = await createRow("equipment", athlete.token, {
        profile_id: own,
        name: "RLS Sichtrad",
        bike_type: "road",
        notes: "GEHEIME TESTNOTIZ",
      });
      const shoe = await createRow("equipment", athlete.token, {
        profile_id: own,
        kind: "shoe",
        name: "RLS Schuh",
        shoe_category: "alltag",
      });

      const view = await rest("GET", `equipment_public?id=in.(${bike.id},${shoe.id})`, {
        token: trainer.token,
      });
      assert.equal(view.ok, true, JSON.stringify(view.data));
      assert.deepEqual(
        view.data.map((r) => r.id),
        [bike.id]
      );
      assert.deepEqual(Object.keys(view.data[0]).sort(), [
        "bike_type",
        "crank_length_mm",
        "created_at",
        "id",
        "name",
        "profile_id",
        "updated_at",
      ]);

      // Die Sicht läuft an RLS vorbei — Schreiben darüber muss am GRANT scheitern.
      const patch = await rest("PATCH", `equipment_public?id=eq.${bike.id}`, {
        token: trainer.token,
        body: { name: "hijack" },
      });
      assert.equal(patch.ok, false, "equipment_public darf nicht beschreibbar sein");
      const del = await rest("DELETE", `equipment_public?id=eq.${bike.id}`, {
        token: trainer.token,
      });
      assert.equal(del.ok, false, "über equipment_public darf nichts gelöscht werden");
    }
  );

  test(
    "equipment (0086): Verweise nur auf eigene Zeilen, Art-Regeln, ein Standardrad",
    { skip: !HAS_CREDS },
    async (t) => {
      const probe = await rest("GET", "equipment?select=id&limit=1", { token: athlete.token });
      if (isMissing(probe)) return t.skip(MIGRATION_0086_MISSING);

      const own = athlete.userId;
      const foreign = await createRow("equipment", trainer.token, {
        profile_id: trainer.userId,
        name: "RLS Trainerrad",
        bike_type: "road",
      });
      const mine = await createRow("equipment", athlete.token, {
        profile_id: own,
        name: "RLS Eigenrad",
        bike_type: "road",
      });

      async function rejected(table, body, why) {
        const res = await rest("POST", table, { token: athlete.token, body });
        if (res.ok) {
          const key = res.data[0].id ? "id" : "ride_key";
          await rest("DELETE", `${table}?${key}=eq.${res.data[0][key]}`, { token: athlete.token });
        }
        assert.equal(res.ok, false, why);
      }
      const part = { profile_id: own, kind: "part", part_type: "chain", name: "x" };
      await rejected("equipment", { ...part, parent_id: foreign.id }, "parent_id auf fremdes Rad");
      await rejected(
        "equipment",
        { profile_id: own, kind: "trainer", name: "x", mounted_bike_id: foreign.id },
        "mounted_bike_id auf fremdes Rad"
      );
      await rejected(
        "equipment_service_log",
        { profile_id: own, bike_id: foreign.id, serviced_on: "2026-01-15", entry_kind: "care" },
        "bike_id auf fremdes Rad"
      );
      await rejected(
        "equipment_intervals",
        { profile_id: own, equipment_id: foreign.id, task: "clean", basis: "km", value: 1 },
        "equipment_id auf fremdes Rad"
      );
      await rejected(
        "ride_equipment",
        { profile_id: own, ride_key: `rls-test-${randomUUID()}`, equipment_id: foreign.id },
        "ride_equipment auf fremdes Rad"
      );
      await rejected("equipment", { ...part, part_type: null }, "Teil ohne part_type");
      await rejected("equipment", { profile_id: own, name: "x" }, "Rad ohne bike_type");
      await rejected(
        "equipment",
        { profile_id: own, name: "x", bike_type: "road", parent_id: mine.id },
        "parent_id bei einem Rad"
      );
      await rejected(
        "equipment",
        { profile_id: own, kind: "shoe", name: "x", bike_type: "road" },
        "bike_type bei einem Schuh"
      );

      // Höchstens ein Standardrad: hat der Account schon eines, scheitert bereits das erste.
      const existing = await rest(
        "GET",
        `equipment?profile_id=eq.${own}&kind=eq.bike&is_default=is.true&select=id`,
        { token: athlete.token }
      );
      if (existing.data.length === 0) {
        await createRow("equipment", athlete.token, {
          profile_id: own,
          name: "RLS Standardrad",
          bike_type: "road",
          is_default: true,
        });
      }
      await rejected(
        "equipment",
        { profile_id: own, name: "x", bike_type: "road", is_default: true },
        "zweites Standardrad"
      );
    }
  );

  test(
    "part_catalog (0086): alle Eingeloggten lesen, nur Admin schreibt, Teile-Art muss passen",
    { skip: !HAS_CREDS },
    async (t) => {
      const probe = await rest("GET", "part_catalog?select=id&limit=1", { token: athlete.token });
      if (isMissing(probe)) return t.skip(MIGRATION_0086_MISSING);

      const anonRead = await rest("GET", "part_catalog");
      assert.notEqual(anonRead.status, 200, "anon sollte die Teile-Liste nicht lesen können");

      const entry = { part_type: "saddle", brand: "RLS Test", model: randomUUID() };
      if (!testAthleteIsAdmin) {
        const insert = await rest("POST", "part_catalog", { token: athlete.token, body: entry });
        assert.equal(insert.ok, false, "Athlet darf die Teile-Liste nicht erweitern");
      }

      const svc = ENV.SUPABASE_SERVICE_ROLE_KEY;
      if (!svc) return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — Rest übersprungen");
      const catalog = await createRow("part_catalog", svc, entry);

      const read = await rest("GET", `part_catalog?id=eq.${catalog.id}`, { token: trainer.token });
      assert.equal(read.data?.length, 1, "jeder Eingeloggte liest die Teile-Liste");
      if (!testAthleteIsAdmin) {
        const patch = await rest("PATCH", `part_catalog?id=eq.${catalog.id}`, {
          token: athlete.token,
          body: { brand: "hijack" },
        });
        assert.equal(patch.data?.length ?? 0, 0, "Athlet darf Einträge nicht ändern");
      }

      // Platzhalter: erst ohne Eintrag, später nur verknüpft — dieselbe Zeile.
      const own = athlete.userId;
      const placeholder = await createRow("equipment", athlete.token, {
        profile_id: own,
        kind: "part",
        part_type: "saddle",
        name: "RLS Sattel",
        brand: entry.brand,
        model: entry.model,
        start_km: 321,
      });
      const linked = await rest("PATCH", `equipment?id=eq.${placeholder.id}`, {
        token: athlete.token,
        body: { catalog_id: catalog.id },
      });
      assert.equal(linked.data?.[0]?.catalog_id, catalog.id, JSON.stringify(linked.data));
      assert.equal(linked.data[0].start_km, 321, "km bleiben beim Verknüpfen");

      const wrongType = await rest("POST", "equipment", {
        token: athlete.token,
        body: {
          profile_id: own,
          kind: "part",
          part_type: "tire_front",
          name: "x",
          catalog_id: catalog.id,
        },
      });
      assert.equal(wrongType.ok, false, "ein Reifen darf nicht auf einen Sattel zeigen");
    }
  );

  test(
    "bikefit_fittings & bikefit_iterations (0048): nur eigener Athlet/Trainer/Admin lesen+schreiben, kein anon",
    { skip: !HAS_CREDS },
    async () => {
      // 1. Anon darf weder fittings noch iterations lesen
      const anonFittings = await rest("GET", "bikefit_fittings");
      assert.notEqual(anonFittings.status, 200, "anon sollte bikefit_fittings nicht lesen können");

      const anonIterations = await rest("GET", "bikefit_iterations");
      assert.notEqual(
        anonIterations.status,
        200,
        "anon sollte bikefit_iterations nicht lesen können"
      );

      // 2. Rad anlegen für den Fitting-Test
      const bikeRes = await rest("POST", "equipment", {
        token: athlete.token,
        body: {
          profile_id: athlete.userId,
          name: "Fit Test Bike",
          bike_type: "road",
        },
      });

      if (bikeRes.status === 404 || bikeRes.data?.message?.includes("does not exist")) {
        console.warn(
          "Migration 0048/0086 noch nicht in dashboard-dev eingespielt — Test übersprungen"
        );
        return;
      }
      const testBikeId = bikeRes.data?.[0]?.id;
      assert.ok(testBikeId, "Test-Bike konnte nicht angelegt werden");
      cleanupTasks.push(async () => {
        await rest("DELETE", `equipment?id=eq.${testBikeId}`, { token: athlete.token });
      });

      // 3. Fitting anlegen durch Athleten
      const fitRes = await rest("POST", "bikefit_fittings", {
        token: athlete.token,
        body: {
          profile_id: athlete.userId,
          bike_id: testBikeId,
          status: "active",
          target_goal: "balanced",
        },
      });

      if (fitRes.status === 404 || fitRes.data?.message?.includes("does not exist")) {
        console.warn("Migration 0048 noch nicht in dashboard-dev eingespielt — Test übersprungen");
        return;
      }
      assert.equal(
        fitRes.ok,
        true,
        `Fitting-Insert fehlgeschlagen: ${JSON.stringify(fitRes.data)}`
      );
      const fittingId = fitRes.data?.[0]?.id;
      assert.ok(fittingId, "Keine fittingId erhalten");
      cleanupTasks.push(async () => {
        await rest("DELETE", `bikefit_fittings?id=eq.${fittingId}`, { token: athlete.token });
      });

      // 4. Zweites aktives Fitting auf demselben Rad muss am partiellen Unique-Index scheitern (B4)
      const dupFitRes = await rest("POST", "bikefit_fittings", {
        token: athlete.token,
        body: {
          profile_id: athlete.userId,
          bike_id: testBikeId,
          status: "active",
        },
      });
      assert.equal(
        dupFitRes.ok,
        false,
        "Zweites aktives Fitting auf demselben Rad hätte scheitern müssen"
      );

      // 5. Iteration anlegen durch Athleten
      const iterRes = await rest("POST", "bikefit_iterations", {
        token: athlete.token,
        body: {
          fitting_id: fittingId,
          sequence: 1,
          points: { legs: { hip: { x: 10, y: 20 } } },
          angles: { kneeAngle: 145 },
          recommendation: { kneeAngle: { direction: "ok" } },
        },
      });
      assert.equal(
        iterRes.ok,
        true,
        `Iteration-Insert fehlgeschlagen: ${JSON.stringify(iterRes.data)}`
      );
      const iterationId = iterRes.data?.[0]?.id;
      assert.ok(iterationId, "Keine iterationId erhalten");

      // 6. Trainer darf Fitting & Iteration seines Athleten lesen
      const trainerFitRead = await rest("GET", `bikefit_fittings?id=eq.${fittingId}`, {
        token: trainer.token,
      });
      assert.equal(trainerFitRead.ok, true);
      assert.equal(
        trainerFitRead.data?.length,
        1,
        "Trainer sollte das Fitting seines Athleten lesen können"
      );

      const trainerIterRead = await rest("GET", `bikefit_iterations?fitting_id=eq.${fittingId}`, {
        token: trainer.token,
      });
      assert.equal(trainerIterRead.ok, true);
      assert.equal(
        trainerIterRead.data?.length,
        1,
        "Trainer sollte die Iteration seines Athleten lesen können"
      );
    }
  );

  // --- 11. profiles.sports (0052, Fahrplan 21 E1) -------------------------
  // Verifikation der neuen Migration 0052_athlete_sports.sql: Sportarten als
  // self-service Spalte auf profiles, sichtbar für Athlet + Trainer über
  // profiles_visible (Q5). PATCH ohne RLS-Match liefert HTTP 200 mit 0
  // Zeilen (s. Kommentar beim session_formats-Admin-Test oben) — Negativ-
  // asserts deshalb data.length prüfen, nicht .ok. Der Originalwert von
  // Athlet 1 wird gesichert und nach dem Test wiederhergestellt, damit kein
  // echter Athlet seinen konfigurierten Wert verliert.

  let originalSports; // undefined = noch nicht geprüft, null = Spalte/Zeile fehlte

  test("profiles.sports: Athlet 1 trägt heute einen gültigen Wert (Golden-Master-Basis)", async () => {
    const read = await rest("GET", `profiles_visible?id=eq.${athlete.userId}&select=id,sports`, {
      token: athlete.token,
    });
    assert.equal(
      read.ok,
      true,
      `profiles_visible-Read fehlgeschlagen: ${JSON.stringify(read.data)}`
    );
    originalSports = read.data?.[0]?.sports ?? null;
    assert.ok(
      Array.isArray(originalSports) && originalSports.length >= 1,
      "Athlet 1 sollte mindestens eine Sportart tragen"
    );
    assert.ok(
      originalSports.every((s) => ["ride", "run", "swim"].includes(s)),
      `Unerwartete Sportart in ${JSON.stringify(originalSports)}`
    );
  });

  test("profiles.sports: Athlet kann eigene Sportarten ändern (self-service)", async () => {
    const patch = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { sports: ["ride", "run"] },
      prefer: "return=minimal",
    });
    assert.equal(patch.ok, true, `sports-Update fehlgeschlagen: ${JSON.stringify(patch.data)}`);
    cleanupTasks.push(async () => {
      const restore = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { sports: originalSports ?? ["ride"] },
        prefer: "return=minimal",
      });
      if (!restore.ok) {
        throw new Error(
          `profiles.sports nicht zurückgesetzt (Original: ${JSON.stringify(originalSports)})`
        );
      }
    });

    const readBack = await rest("GET", `profiles_visible?id=eq.${athlete.userId}&select=sports`, {
      token: athlete.token,
    });
    assert.equal(readBack.ok, true);
    assert.deepEqual(
      readBack.data?.[0]?.sports,
      ["ride", "run"],
      "sports-Update wurde nicht übernommen"
    );
  });

  test("profiles.sports: leeres Array scheitert am Check-Constraint", async () => {
    const bad = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { sports: [] },
      prefer: "return=minimal",
    });
    // PATCH mit Constraint-Verletzung wirft einen echten Fehler (kein
    // stilles 0-Rows), .ok ist hier verlässlich.
    assert.equal(bad.ok, false, "Leere sports-Liste hätte am Check-Constraint scheitern müssen");
  });

  test("profiles.sports: ungültige Sportart scheitert am Check-Constraint", async () => {
    const bad = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { sports: ["strength"] },
      prefer: "return=minimal",
    });
    assert.equal(bad.ok, false, "sports=['strength'] hätte am Check-Constraint scheitern müssen");
  });

  test("profiles.sports: Athlet darf fremde Sportarten nicht ändern (RLS)", async () => {
    const patch = await rest("PATCH", `profiles?id=eq.${trainer.userId}`, {
      token: athlete.token,
      body: { sports: ["ride", "swim"] },
      prefer: "return=minimal",
    });
    // RLS blendet die fremde Zeile aus -> 0 betroffene Zeilen (HTTP 200).
    assert.equal(
      patch.data?.length ?? 0,
      0,
      "Athlet konnte fremde sports ändern — RLS greift nicht"
    );
  });

  test("profiles.sports: Trainer sieht die Sportarten seines gecoachten Athleten (profiles_visible)", async (t) => {
    if (!coachLinkOk) return t.skip(coachSkip());
    const trainerView = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=id,sports`,
      { token: trainer.token }
    );
    assert.equal(trainerView.ok, true);
    assert.equal(
      trainerView.data.length,
      1,
      "profiles_visible führt die Zeile des gecoachten Athleten nicht"
    );
    assert.ok(
      Array.isArray(trainerView.data[0].sports) && trainerView.data[0].sports.length >= 1,
      "Trainer sieht keine gültigen Sportarten des gecoachten Athleten"
    );
  });

  // --- 9. waitlist (0054): anon/authenticated dürfen NUR einfügen --------
  // Öffentliche Landing-Warteliste, anon/authenticated haben nur INSERT.
  // Insert mit `return=minimal`: der rest()-Default `return=representation`
  // liest die neue Zeile zurück und bräuchte dafür SELECT — genau das hat
  // anon absichtlich nicht (die App nutzt supabase-js ohne .select(), also
  // ebenfalls minimal). Aufräumen geht nur per Service-Role, weil anon kein
  // DELETE hat; ohne Service-Role-Key wird der Insert-Test übersprungen,
  // statt eine Zeile in dashboard-dev liegen zu lassen.

  const WAITLIST_SENTINEL = `rls-test-${Date.now()}@example.com`;

  test("waitlist: anon darf eine E-Mail eintragen", async (t) => {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) {
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufräumen kein Insert-Test");
    }
    const insert = await rest("POST", "waitlist", {
      token: null,
      body: { email: WAITLIST_SENTINEL },
      prefer: "return=minimal",
    });
    assert.equal(
      insert.ok,
      true,
      `waitlist-Insert für anon fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `waitlist?email=eq.${encodeURIComponent(WAITLIST_SENTINEL)}`,
        {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          prefer: "return=minimal",
        }
      );
      if (!del.ok) throw new Error(`waitlist-Sentinel nicht gelöscht: ${JSON.stringify(del.data)}`);
    });
  });

  // 0055: anon darf nur die Spalte `email` setzen, `source` & Co. nicht.
  // Aufräumen trotzdem registrieren: fehlt 0055 in dashboard-dev, geht der
  // Insert durch und die Zeile soll nicht liegen bleiben.
  const WAITLIST_SOURCE_SENTINEL = `rls-test-source-${Date.now()}@example.com`;

  test("waitlist: anon darf source NICHT selbst setzen (nur email-Spaltenrecht, 0055)", async (t) => {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) {
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufräumen kein Insert-Test");
    }
    cleanupTasks.push(async () => {
      const del = await rest(
        "DELETE",
        `waitlist?email=eq.${encodeURIComponent(WAITLIST_SOURCE_SENTINEL)}`,
        {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          prefer: "return=minimal",
        }
      );
      if (!del.ok)
        throw new Error(`waitlist-Source-Sentinel nicht gelöscht: ${JSON.stringify(del.data)}`);
    });
    const insert = await rest("POST", "waitlist", {
      token: null,
      body: { email: WAITLIST_SOURCE_SENTINEL, source: "manipuliert" },
      prefer: "return=minimal",
    });
    assert.equal(
      insert.ok,
      false,
      "anon darf source nicht setzen — nur INSERT (email) ist gegrantet"
    );
  });

  test("waitlist: anon kann die Warteliste NICHT lesen (kein select-Grant)", async () => {
    const read = await rest("GET", "waitlist?select=email&limit=1", { token: null });
    assert.equal(read.ok, false, "anon darf die waitlist nicht lesen — kein select-Grant");
  });

  // --- 10. nutrition_goals (0058): owner-only, kein Coach-Zugriff ----------
  // Strikte Owner-only-RLS (kein is_coach_of/is_admin, anders als bikefit/0048).
  // INSERT mit return=representation gibt die Zeile zurück (SELECT läuft dann
  // über die owner-only Policy). Aufräumen über id im cleanupTasks.

  const NG_GOAL_TYPE = "maintain";
  const ngSkip = () =>
    !nutritionGoalsTableReady
      ? "nutrition_goals nicht lesbar — Migration 0058 vermutlich noch nicht eingespielt"
      : false;

  async function insertNutritionGoalRow(over = {}) {
    const insert = await rest("POST", "nutrition_goals", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        goal_type: NG_GOAL_TYPE,
        ...over,
      },
    });
    assert.equal(
      insert.ok,
      true,
      `nutrition_goals-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `nutrition_goals?id=eq.${id}`, { token: athlete.token });
      if (!del.ok)
        throw new Error(
          `nutrition_goals-Testzeile ${id} nicht gelöscht: ${JSON.stringify(del.data)}`
        );
    });
    return id;
  }

  test("nutrition_goals: Athlet legt eigene Zeile an und liest sie, anon sieht nichts (kein GRANT)", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    const id = await insertNutritionGoalRow();

    const ownRead = await rest("GET", `nutrition_goals?id=eq.${id}`, { token: athlete.token });
    assert.equal(ownRead.ok, true);
    assert.equal(ownRead.data.length, 1, "Athlet liest die eigene nutrition_goals-Zeile nicht");

    const anonRead = await rest("GET", `nutrition_goals?id=eq.${id}`, { token: null });
    assert.equal(anonRead.ok, false, "anon darf nutrition_goals nicht lesen (kein GRANT)");
  });

  test("nutrition_goals: Athlet kann keine Zeile für eine fremde profile_id anlegen (WITH CHECK)", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    // Owner-only: trainer.userId als fremde profile_id -> WITH CHECK (profile_id = auth.uid()) scheitert
    const insert = await rest("POST", "nutrition_goals", {
      token: athlete.token,
      body: {
        profile_id: trainer.userId,
        goal_type: NG_GOAL_TYPE,
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert für fremde profile_id hätte an der WITH-CHECK-Policy scheitern müssen"
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      const strayId = insert.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `nutrition_goals?id=eq.${strayId}`, { token: athlete.token });
      });
    }
  });

  test("nutrition_goals: unbekannter goal_type scheitert am Check-Constraint", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    const bad = await rest("POST", "nutrition_goals", {
      token: athlete.token,
      body: {
        profile_id: athlete.userId,
        goal_type: "sonstwas",
      },
    });
    assert.equal(bad.ok, false, "goal_type='sonstwas' hätte am Check-Constraint scheitern müssen");
  });

  test("nutrition_goals: Trainer sieht die Zeile seines Athleten NICHT (owner-only, kein is_coach_of)", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    if (!coachLinkOk) return t.skip("Trainer-ST ist nicht als Coach verknüpft");
    const id = await insertNutritionGoalRow({ goal_type: "gain", pace_per_week_kg: 0.3 });

    // Trainer-SELECT: RLS blendet die nicht "besessene" Zeile aus -> HTTP 200 mit data: [], kein Fehlerstatus
    const trainerRead = await rest("GET", `nutrition_goals?id=eq.${id}`, { token: trainer.token });
    assert.equal(trainerRead.ok, true);
    assert.equal(
      trainerRead.data?.length ?? 0,
      0,
      "Trainer sollte die nutrition_goals-Zeile des Athleten nicht sehen (owner-only)"
    );

    // Trainer-DELETE ebenfalls unsichtbar
    const trainerDel = await rest("DELETE", `nutrition_goals?id=eq.${id}`, {
      token: trainer.token,
    });
    assert.equal(
      trainerDel.data?.length ?? 0,
      0,
      "Trainer konnte die nutrition_goals-Zeile des Athleten löschen — RLS hätte sie ausblenden müssen"
    );

    // Zeile ist noch da
    const stillThere = await rest("GET", `nutrition_goals?id=eq.${id}`, { token: athlete.token });
    assert.equal(
      stillThere.data.length,
      1,
      "nutrition_goals-Zeile wurde durch Trainer-Operation entfernt"
    );
  });

  test("nutrition_goals: Athlet kann NICHT aktualisieren (Append-Only, kein update-GRANT), aber löschen", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    const id = await insertNutritionGoalRow({ goal_type: "lose", pace_per_week_kg: -0.5 });

    // Athlet darf NICHT aktualisieren — kein update-GRANT für authenticated.
    // PostgREST antwortet mit 405 (Method Not Allowed) oder 400.
    const update = await rest("PATCH", `nutrition_goals?id=eq.${id}`, {
      token: athlete.token,
      body: { pace_per_week_kg: -0.3 },
    });
    assert.equal(
      update.ok,
      false,
      "PATCH an nutrition_goals hätte ohne update-GRANT scheitern müssen"
    );

    // Athlet löscht die eigene Zeile (weiterhin erlaubt)
    const del = await rest("DELETE", `nutrition_goals?id=eq.${id}`, {
      token: athlete.token,
    });
    assert.equal(del.ok, true);
    assert.equal(
      del.data.length,
      1,
      "Athlet konnte die eigene nutrition_goals-Zeile nicht löschen"
    );
  });

  test("nutrition_goals: anon darf gar nicht einfuegen (kein GRANT)", async (t) => {
    if (ngSkip()) return t.skip(ngSkip());
    const insert = await rest("POST", "nutrition_goals", {
      token: null,
      body: {
        profile_id: athlete.userId,
        goal_type: "maintain",
      },
    });
    assert.equal(insert.ok, false, "anon darf nutrition_goals nicht einfuegen (kein GRANT)");
  });

  // --- 11. recipe_votes (0063): community-voting, authenticated-read-all,
  //     self-insert/update, kein DELETE --------------------------------
  // Strikte RLS (V3): SELECT for all authenticated, INSERT/UPDATE nur eigener
  // Vote (athlete_id = auth.uid()), DELETE gar nicht (nur per service_role).
  // Referenziert recipes(id) on delete cascade – fuer den Test wird zuerst
  // ein Rezept per service_role angelegt (RLS-Bypass), damit die FK-Referenz
  // existiert. Ohne service_role-Key wird der ganze Block uebersprungen, um
  // keine Waisen liegen zu lassen.
  //
  // Da recipe_votes absichtlich kein DELETE-Grant fuer authenticated hat,
  // wird das Aufraeumen per service_role gemacht. Der Test registriert daher
  // zwei Cleanup-Schritte: (1) Vote loeschen, (2) Recipe loeschen (cascaded).
  // Fehlt service_role in .env, muessen die Tests ausgelassen werden.

  const rvSkip = () =>
    !recipeVotesTableReady
      ? "recipe_votes nicht lesbar — Migration 0063 vermutlich noch nicht eingespielt"
      : false;

  /** Legt ein Test-Rezept an (service_role, RLS-Bypass). */
  async function ensureTestRecipe() {
    const insert = await rest("POST", "recipes", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: {
        source: "own",
        // Seit 0076 gibt es Daumen nur auf Rezepte in Pruefung
        status: "pending",
        title: "RLS-Test-Rezept",
        meal_type: ["dinner"],
      },
    });
    assert.equal(
      insert.ok,
      true,
      `Test-Rezept-Insert (service_role) fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const recipeId = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `recipes?id=eq.${recipeId}`, {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      });
      if (!del.ok)
        throw new Error(
          `recipe_votes-Test-Rezept ${recipeId} nicht geloescht: ${JSON.stringify(del.data)}`
        );
    });
    return recipeId;
  }

  async function insertVoteRow(recipeId, over = {}) {
    const insert = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: {
        recipe_id: recipeId,
        athlete_id: athlete.userId,
        vote: "up",
        ...over,
      },
    });
    assert.equal(
      insert.ok,
      true,
      `recipe_votes-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const id = insert.data[0].id;
    // Cleanup per service_role (kein DELETE-Grant fuer authenticated)
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `recipe_votes?id=eq.${id}`, {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      });
      if (!del.ok)
        throw new Error(
          `recipe_votes-Testzeile ${id} nicht geloescht (service_role): ${JSON.stringify(del.data)}`
        );
    });
    return id;
  }

  test("recipe_votes: Athlet legt eigenen Vote an und liest ihn, anon liest nichts (kein GRANT)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");
    const recipeId = await ensureTestRecipe();
    const id = await insertVoteRow(recipeId);

    const ownRead = await rest("GET", `recipe_votes?id=eq.${id}&select=vote,comment`, {
      token: athlete.token,
    });
    assert.equal(ownRead.ok, true);
    assert.equal(ownRead.data.length, 1, "Athlet liest den eigenen Vote nicht");
    assert.equal(ownRead.data[0].vote, "up");

    const anonRead = await rest("GET", `recipe_votes?id=eq.${id}`, { token: null });
    assert.equal(anonRead.ok, false, "anon darf recipe_votes nicht lesen (kein GRANT)");
  });

  test("recipe_votes: ein anderer Athlet liest fremde Votes NICHT (0076: eigene Zeile, Admin alle)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");
    if (!coachLinkOk) return t.skip("Coach-Verknuepfung fehlt — Trainer-Login nicht verfuegbar");
    if (testTrainerIsAdmin)
      return t.skip("Trainer-Test-Account hat is_admin=true — der Admin sieht alle Votes");

    const recipeId = await ensureTestRecipe();
    const id = await insertVoteRow(recipeId);

    // Trainer (authenticated, nicht der Athlet, kein Admin) sieht den Vote des Athleten nicht
    const trainerRead = await rest("GET", `recipe_votes?id=eq.${id}&select=vote,athlete_id`, {
      token: trainer.token,
    });
    assert.equal(trainerRead.ok, true);
    assert.deepEqual(trainerRead.data, [], "fremder Vote (mit Athlet-ID) darf nicht lesbar sein");
  });

  test("recipe_votes: UPDATE des eigenen Votes aendert vote-Wert (up->down)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const id = await insertVoteRow(recipeId, { vote: "up" });

    // UPDATE auf 'down'
    const update = await rest("PATCH", `recipe_votes?id=eq.${id}`, {
      token: athlete.token,
      body: { vote: "down" },
    });
    assert.equal(update.ok, true);
    assert.equal(
      update.data?.[0]?.vote,
      "down",
      "UPDATE des eigenen Votes hat vote-Wert nicht geaendert"
    );

    // Zuruecklesen: 'down'
    const readBack = await rest("GET", `recipe_votes?id=eq.${id}&select=vote`, {
      token: athlete.token,
    });
    assert.equal(readBack.data[0].vote, "down");
  });

  test("recipe_votes: UPDATE auf fremden Vote schlaegt still (0 rows)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");
    if (!coachLinkOk) return t.skip("Coach-Verknuepfung fehlt — Trainer-Login nicht verfuegbar");

    const recipeId = await ensureTestRecipe();
    const id = await insertVoteRow(recipeId, { vote: "up" });

    // Trainer versucht, Athlet 1's Vote zu aendern (RLS: trainer.auth.uid() != athlete_id)
    const foreignUpdate = await rest("PATCH", `recipe_votes?id=eq.${id}`, {
      token: trainer.token,
      body: { vote: "down" },
    });
    assert.equal(
      foreignUpdate.data?.length ?? 0,
      0,
      "Fremder UPDATE auf recipe_votes haette still 0 Zeilen treffen muessen"
    );
  });

  test("recipe_votes: Athlet kann keinen Vote fuer fremde athlete_id anlegen (WITH CHECK)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const insert = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: {
        recipe_id: recipeId,
        athlete_id: trainer.userId, // fremde athlete_id
        vote: "up",
      },
    });
    assert.equal(
      insert.ok,
      false,
      "Insert mit fremder athlete_id haette an WITH-CHECK-Policy scheitern muessen"
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      const strayId = insert.data[0].id;
      cleanupTasks.push(async () => {
        await rest("DELETE", `recipe_votes?id=eq.${strayId}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      });
    }
  });

  test("recipe_votes: DELETE des eigenen Votes schlaegt still (keine DELETE-Policy)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const id = await insertVoteRow(recipeId, { vote: "up" });

    // Athlet versucht eigenen Vote zu loeschen -> keine DELETE-Policy -> 0 rows
    const ownDel = await rest("DELETE", `recipe_votes?id=eq.${id}`, {
      token: athlete.token,
    });
    assert.equal(
      ownDel.data?.length ?? 0,
      0,
      "DELETE des eigenen Votes haette ohne Policy 0 Zeilen treffen muessen"
    );

    // Vote existiert noch
    const stillThere = await rest("GET", `recipe_votes?id=eq.${id}`, { token: athlete.token });
    assert.equal(stillThere.data.length, 1, "Vote wurde trotz fehlender DELETE-Policy entfernt");
  });

  test("recipe_votes: unbekannter vote-Wert scheitert am Check-Constraint", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const bad = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: {
        recipe_id: recipeId,
        athlete_id: athlete.userId,
        vote: "neutral",
      },
    });
    assert.equal(bad.ok, false, "vote='neutral' haette am CHECK-Constraint scheitern muessen");
  });

  test("recipe_votes: zweiter Insert fuer selbes (recipe_id, athlete_id) scheitert am unique-Constraint", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const first = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, vote: "up" },
    });
    assert.equal(first.ok, true, `Erster Insert fehlgeschlagen: ${JSON.stringify(first.data)}`);
    const firstId = first.data[0].id;
    // Cleanup: erste Zeile per service_role (falls der zweite Insert NICHT scheitert und
    // wir zwei Zeilen haben) — zweiten Cleanup ggf. im catch-Block.
    const cleanupId = firstId;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipe_votes?id=eq.${cleanupId}`, {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      });
    });

    const dup = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, vote: "down" },
    });
    assert.equal(
      dup.ok,
      false,
      "Doppelter (recipe_id, athlete_id)-Insert haette am unique-Constraint scheitern muessen"
    );
  });

  test("recipe_votes: anon darf gar kein Recipe-Voting machen (kein GRANT)", async (t) => {
    if (rvSkip()) return t.skip(rvSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Aufraeumen kein Insert-Test");

    const recipeId = await ensureTestRecipe();
    const anonInsert = await rest("POST", "recipe_votes", {
      token: null,
      body: {
        recipe_id: recipeId,
        athlete_id: athlete.userId,
        vote: "up",
      },
    });
    assert.equal(anonInsert.ok, false, "anon darf recipe_votes nicht einfuegen (kein GRANT)");
  });

  // --- 11. recipes (0062): shared library RLS policies --------------------
  // Verifikation der neuen Migration 0062_recipes_rls.sql. Getestet:
  //   SELECT: approved/pending fuer alle, rejected nur fuer submitter/admin
  //   INSERT: source='athlete' + status='pending' + submitted_by=auth.uid()
  //           (andere source/status/submitted_by scheitern)
  //   UPDATE: submitter auf eigenes pending, NICHT status/rejection_reason
  //           (E16/Review Finding 1 — Trigger guard)
  //   E18:   content nach approved/rejected blockt (auch fuer admin)
  //   DELETE: admin only (Athlet bekommt 0 Zeilen)
  //
  // Admin-spezifische Tests (status-Update, delete) nutzen service_role
  // zum temporaeren Setzen von profiles.is_admin (einziger Schreibpfad
  // fuer diese Spalte). Voraussetzung: SUPABASE_SERVICE_ROLE_KEY in .env.
  //
  // Rezepte: kollisionsfreier Schluessel ueber externe id (uuid) —
  // die id aus dem INSERT-Rueckgabewert wird im Cleanup geloescht.

  let recipesTableReady = false;

  const RECIPE_SENTINEL_TITLE = "RLS-Test-Rezept";
  const RECIPE_UPDATED_TITLE = "RLS-Test-Rezept-Updated";

  async function insertRecipeRow(token, over = {}) {
    const insert = await rest("POST", "recipes", {
      token,
      body: {
        source: "athlete",
        status: "pending",
        submitted_by: athlete.userId,
        title: RECIPE_SENTINEL_TITLE,
        meal_type: ["lunch", "dinner"],
        servings: 2,
        ...over,
      },
    });
    // Kein assert hier — der Aufrufer will ggf. einen Fehlschlag testen
    return insert;
  }

  /** Setup-Zeile: ein Athleten-Rezept (pending, submitted_by = Test-Athlet) über den Service-Key.
   *  Seit 0071 dürfen Athleten selbst nicht mehr einfügen. `over` überschreibt Felder.
   *  Ohne Service-Key liefert die Funktion ein nicht-ok-Ergebnis → der Aufrufer überspringt. */
  async function insertRecipeSetup(over = {}) {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) return { ok: false, status: 0, data: null };
    return insertRecipeRow(ENV.SUPABASE_SERVICE_ROLE_KEY, over);
  }

  /** Setzt profiles.is_verified_author (nur Service-Key) und stellt den Ausgangswert im Cleanup wieder her. */
  async function setVerifiedAuthor(profileId, value) {
    const before = await rest("GET", `profiles?id=eq.${profileId}&select=is_verified_author`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    const original = before.data?.[0]?.is_verified_author ?? false;
    // return=minimal: der Dienst hat nur Spaltenrechte auf profiles, "return=representation"
    // würde alle Spalten zurücklesen wollen und mit 42501 scheitern (gilt auch für admin-api).
    cleanupTasks.push(async () => {
      await rest("PATCH", `profiles?id=eq.${profileId}`, {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        body: { is_verified_author: original },
        prefer: "return=minimal",
      });
    });
    return rest("PATCH", `profiles?id=eq.${profileId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { is_verified_author: value },
      prefer: "return=minimal",
    });
  }

  test("recipes: Tabelle ist lesbar (0062 eingespielt?)", async () => {
    const probe = await rest("GET", "recipes?select=id,title&limit=1", { token: athlete.token });
    // Status 404/Relation does not exist = Migration fehlt in dashboard-dev
    if (
      probe.status === 404 ||
      (probe.data &&
        typeof probe.data === "object" &&
        probe.data.message?.includes?.("does not exist"))
    ) {
      console.warn(
        "Migration 0062_recipes_rls.sql noch nicht in dashboard-dev eingespielt — alle recipes-Tests uebersprungen"
      );
      recipesTableReady = false;
      return;
    }
    recipesTableReady = true;
    assert.equal(probe.ok, true, `recipes-Read lesbar: ${JSON.stringify(probe.data)}`);
  });

  const recipesSkip = () =>
    !recipesTableReady
      ? "recipes-Tabelle nicht lesbar — Migration 0062 vermutlich noch nicht eingespielt"
      : false;

  // Nicht-Admin-Verbotstests: der Trainer-Account ist die Nicht-Admin-Identität
  // (der Athlet-Account ist auf dashboard-dev Admin, s. Issue #23).
  const nonAdminActorSkip = () => {
    const base = recipesSkip();
    if (base) return base;
    if (testTrainerIsAdmin)
      return "Trainer-Test-Account hat is_admin=true — Verbotstests brauchen einen Nicht-Admin";
    return false;
  };

  test("recipes: anon kann NICHT lesen (kein GRANT)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    const read = await rest("GET", "recipes?select=id,title&limit=1", { token: null });
    assert.equal(read.ok, false, "anon darf recipes nicht lesen (kein GRANT)");
  });

  test("recipes: Nicht-Admin kann approved+pending lesen, fremdes rejected nicht", async (t) => {
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());

    // Drei Rezepte anlegen: pending (eigenes), approved (via service_role),
    // rejected (via service_role)
    const pending = await insertRecipeSetup({ submitted_by: trainer.userId });
    assert.equal(pending.ok, true, `pending-Rezept anlegen: ${JSON.stringify(pending.data)}`);
    const pendingId = pending.data[0].id;
    cleanupTasks.push(async () => {
      // Loeschen nur via service_role (Athlet darf nicht loeschen)
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${pendingId}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      }
    });

    // Approved-Rezept via service_role (RLS-Bypass) anlegen
    const approved = await rest("POST", "recipes", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: {
        source: "spoonacular",
        status: "approved",
        title: RECIPE_SENTINEL_TITLE + "-approved",
        meal_type: ["lunch", "dinner"],
        servings: 2,
      },
    });
    assert.equal(
      approved.ok || (approved.status >= 200 && approved.status < 300),
      true,
      `approved-Rezept anlegen (service_role): ${JSON.stringify(approved.data)}`
    );
    const approvedId = Array.isArray(approved.data) ? approved.data[0]?.id : approved.data?.id;
    assert.ok(approvedId, "approved-Rezept hat keine id");
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${approvedId}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      }
    });

    // Rejected-Rezept via service_role mit rejection_reason
    const rejected = await rest("POST", "recipes", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: {
        source: "spoonacular",
        status: "rejected",
        rejection_reason: "Test-Ablehnung",
        title: RECIPE_SENTINEL_TITLE + "-rejected",
        meal_type: ["dinner"],
        servings: 2,
      },
    });
    assert.equal(
      rejected.ok || (rejected.status >= 200 && rejected.status < 300),
      true,
      `rejected-Rezept anlegen (service_role): ${JSON.stringify(rejected.data)}`
    );
    const rejectedId = Array.isArray(rejected.data) ? rejected.data[0]?.id : rejected.data?.id;
    assert.ok(rejectedId, "rejected-Rezept hat keine id");
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${rejectedId}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      }
    });

    // Athlet sieht pending (eigenes)
    const ownPending = await rest("GET", `recipes?id=eq.${pendingId}&select=id,title,status`, {
      token: trainer.token,
    });
    assert.equal(ownPending.ok, true);
    assert.equal(ownPending.data.length, 1, "Athlet sieht eigenes pending-Rezept nicht");

    // Athlet sieht approved (anderes)
    const athleteApproved = await rest(
      "GET",
      `recipes?id=eq.${approvedId}&select=id,title,status`,
      {
        token: trainer.token,
      }
    );
    assert.equal(athleteApproved.ok, true);
    assert.equal(
      athleteApproved.data.length,
      1,
      "Athlet sieht approved-Rezept eines anderen nicht (sollte approved+pending fuer alle sein)"
    );
    assert.equal(athleteApproved.data[0].status, "approved");

    // Nicht-Admin sieht fremdes rejected nicht (submitted_by != auth.uid())
    const athleteRejected = await rest(
      "GET",
      `recipes?id=eq.${rejectedId}&select=id,title,status`,
      {
        token: trainer.token,
      }
    );
    assert.equal(athleteRejected.ok, true);
    assert.equal(
      athleteRejected.data.length,
      0,
      "Athlet sollte rejected-Rezept eines anderen NICHT sehen (nur submitter/admin)"
    );
  });

  test("recipes: Athlet kann rejected mit eigenem submitted_by sehen", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    // Dafuer muss ein rejected-Rezept angelegt sein, bei dem athlete.userId
    // der submitted_by ist — das geht nicht per service_role (dann waere
    // submitted_by=null). Stattdessen per Direkt-Insert... aber authenticated
    // kann nur status='pending' setzen. Den Status aendern geht nur ueber
    // service_role.
    //
    // Loesung: eigenes pending-Rezept, dann status per service_role auf
    // rejected setzen + rejection_reason hinzufuegen.
    const ownPending = await insertRecipeSetup({ title: "RLS-Test-Rejected-By-Me" });
    if (!ownPending.ok)
      return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen — Test uebersprungen");
    const ownId = ownPending.data[0].id;
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${ownId}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // Service-Role setzt auf rejected (simuliert Admin-Entscheidung)
    const adminReject = await rest("PATCH", `recipes?id=eq.${ownId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "rejected", rejection_reason: "RLS-Test: Ablehnungsgrund sichtbar?" },
      prefer: "return=representation",
    });
    assert.equal(
      adminReject.ok,
      true,
      `Admin-Reject fehlgeschlagen: ${JSON.stringify(adminReject.data)}`
    );

    // Athlet sieht sein eigenes rejected + reason
    const ownRejected = await rest(
      "GET",
      `recipes?id=eq.${ownId}&select=id,title,status,rejection_reason`,
      {
        token: athlete.token,
      }
    );
    assert.equal(ownRejected.ok, true);
    assert.equal(
      ownRejected.data.length,
      1,
      "Athlet sieht eigenes rejected-Rezept nicht (E16/E17)"
    );
    assert.equal(ownRejected.data[0].status, "rejected");
    assert.equal(ownRejected.data[0].rejection_reason, "RLS-Test: Ablehnungsgrund sichtbar?");
  });

  test("recipes: Athlet INSERT ist gesperrt, auch der früher gültige Fall (0071, S1-12)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    // Früher gültig: source=athlete, status=pending, submitted_by=self. Seit 0071 gibt es keine
    // INSERT-Policy für authenticated mehr — der einzige Schreibpfad ist der Dienst (admin-api).
    const insert = await insertRecipeRow(athlete.token, { title: "RLS-Test-Insert-Gesperrt" });
    assert.equal(insert.ok, false, "Direkter Athleten-Insert muss gesperrt sein (0071)");
    assert.equal(
      insert.status,
      403,
      `erwartet 403 (RLS), war ${insert.status}: ${JSON.stringify(insert.data)}`
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      cleanupTasks.push(async () => {
        await rest("DELETE", `recipes?id=eq.${insert.data[0].id}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      });
    }
  });

  test("recipes: Athlet INSERT fails — status=approved (WITH CHECK)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    const insert = await insertRecipeRow(athlete.token, {
      title: "RLS-Test-Insert-Approved",
      status: "approved",
    });
    assert.equal(
      insert.ok,
      false,
      "Insert mit status=approved haette scheitern muessen (WITH CHECK)"
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      cleanupTasks.push(async () => {
        if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
          await rest("DELETE", `recipes?id=eq.${insert.data[0].id}`, {
            token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          });
        }
      });
    }
  });

  test("recipes: Athlet INSERT fails — source=own (WITH CHECK)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    const insert = await insertRecipeRow(athlete.token, {
      title: "RLS-Test-Insert-Own",
      source: "own",
      submitted_by: null, // Constraint (source<>'athlete' or submitted_by is not null) erlaubt source='own' mit null
    });
    assert.equal(insert.ok, false, "Insert mit source=own haette scheitern muessen (WITH CHECK)");
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      cleanupTasks.push(async () => {
        if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
          await rest("DELETE", `recipes?id=eq.${insert.data[0].id}`, {
            token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          });
        }
      });
    }
  });

  test("recipes: Athlet INSERT fails — submitted_by=B (WITH CHECK)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    const insert = await insertRecipeRow(athlete.token, {
      title: "RLS-Test-Insert-Foreign",
      submitted_by: trainer.userId,
    });
    assert.equal(
      insert.ok,
      false,
      "Insert mit fremdem submitted_by haette scheitern muessen (WITH CHECK)"
    );
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      cleanupTasks.push(async () => {
        if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
          await rest("DELETE", `recipes?id=eq.${insert.data[0].id}`, {
            token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          });
        }
      });
    }
  });

  test("recipes: Athlet UPDATE content on own pending — 0 rows (0071, S1-12: Änderung nur über den Dienst)", async (t) => {
    // Nicht-Admin-Identität = der Trainer (der Test-Athlet ist auf dashboard-dev Admin und darf
    // laut recipes_update_status_admin ohnehin ändern).
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());
    const own = await insertRecipeSetup({
      submitted_by: trainer.userId,
      title: "RLS-Test-Update-Content",
    });
    if (!own.ok)
      return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen (Service-Key fehlt?)");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
    });

    // Früher durfte der Einreicher den Titel ändern. Seit 0071 fehlt die UPDATE-Policy:
    // PostgREST liefert 200 mit leerer Liste (RLS blendet die Zeile aus), nichts ändert sich.
    const update = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: trainer.token,
      body: { title: RECIPE_UPDATED_TITLE },
    });
    assert.equal(
      update.data?.length ?? 0,
      0,
      "Ein Nicht-Admin darf den Inhalt nicht mehr direkt ändern (0071)"
    );
    const readBack = await rest("GET", `recipes?id=eq.${id}&select=title`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      readBack.data?.[0]?.title,
      "RLS-Test-Update-Content",
      "Titel darf unverändert sein"
    );
  });

  test("recipes: Athlet UPDATE content on foreign pending — 0 rows (RLS)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());

    // Zweites pending-Rezept durch service_role (submitted_by=null)
    // geht nicht — submitted_by=null verletzt Constraint bei source='athlete'.
    // Stattdessen ein pending-Rezept von trainer.userId via service_role.
    // Geht nicht, weil source='athlete' submitted_by erfordert.
    //
    // Stattdessen: eigenes Rezept von Athlet A, Versuch von Athlet B (hier:
    // es gibt nur den einen athlete-Account, also ein Rezept via service_role
    // mit submitted_by=athlete.userId und testen, dass der Trainer (der nicht
    // submitter ist) es nicht updaten kann).
    const other = await rest("POST", "recipes", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: {
        source: "athlete",
        status: "pending",
        submitted_by: athlete.userId,
        title: "RLS-Test-Foreign-Update",
        meal_type: ["breakfast"],
        servings: 1,
      },
    });
    assert.equal(
      other.ok || (other.status >= 200 && other.status < 300),
      true,
      `Fremdes pending-Rezept anlegen: ${JSON.stringify(other.data)}`
    );
    const otherId = Array.isArray(other.data) ? other.data[0]?.id : other.data?.id;
    assert.ok(otherId, "Fremdes Rezept hat keine id");
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${otherId}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // Trainer (nicht submitter) versucht Update
    const trainerUpdate = await rest("PATCH", `recipes?id=eq.${otherId}`, {
      token: trainer.token,
      body: { title: "Foreign-Update-Versuch" },
    });
    // RLS blendet nicht-eigene pending-Zeilen aus: HTTP 200 mit data: []
    assert.equal(
      trainerUpdate.data?.length ?? 0,
      0,
      "Nicht-Submitter konnte title fremden pending-Rezepts aendern — RLS greift nicht"
    );
  });

  test("recipes: Nicht-Admin UPDATE status — 0 rows (WITH CHECK / Trigger E16)", async (t) => {
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());
    const own = await insertRecipeSetup({
      submitted_by: trainer.userId,
      title: "RLS-Test-Update-Status",
    });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // Athlet versucht status auf approved zu setzen
    // E16-Trigger blockt — da der Trigger VOR dem RLS-Using-Check feuert,
    // ist das ein harter Fehler (42501), kein stilles 0-Rows.
    // Seit 0071 gibt es für Athleten keine UPDATE-Policy mehr: RLS blendet die Zeile aus
    // (200 mit leerer Liste), der Trigger wird gar nicht erst erreicht. Entscheidend bleibt:
    // der Status ändert sich nicht.
    const updateStatus = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: trainer.token,
      body: { status: "approved" },
    });
    assert.ok(
      !updateStatus.ok || (updateStatus.data?.length ?? 0) === 0,
      "Athlet konnte status am eigenen pending setzen"
    );
    const readBack = await rest("GET", `recipes?id=eq.${id}&select=status`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(readBack.data?.[0]?.status, "pending", "Status muss pending bleiben");
  });

  test("recipes: Nicht-Admin UPDATE rejection_reason — 0 rows (Trigger E16, Review Finding 1)", async (t) => {
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());
    const own = await insertRecipeSetup({
      submitted_by: trainer.userId,
      title: "RLS-Test-Update-Rejection",
    });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // Athlet versucht rejection_reason zu setzen
    // E16-Trigger blockt mit Exception (42501) — rejection_reason darf
    // nicht durch Athlet gesetzt werden, auch nicht am eigenen pending.
    // Seit 0071 greift schon die RLS (keine UPDATE-Policy für Athleten): leere Liste statt Trigger-Fehler.
    const updateReason = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: trainer.token,
      body: { rejection_reason: "Eigenmaechtig" },
    });
    assert.ok(
      !updateReason.ok || (updateReason.data?.length ?? 0) === 0,
      "Athlet konnte rejection_reason am eigenen pending setzen"
    );
    const readBack = await rest("GET", `recipes?id=eq.${id}&select=rejection_reason`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      readBack.data?.[0]?.rejection_reason ?? null,
      null,
      "rejection_reason muss leer bleiben"
    );
  });

  test("recipes: Athlet UPDATE content after approval blocked (E18 Trigger, race condition edge case #16)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());

    // Edge Case (Issue #16): "Simultaneous submitter content-edit and admin
    // status-change in the same window → admin approves while submitter edit
    // is in flight → edit fails."
    // Hier sequentiell simuliert: admin approved zuerst, dann submitter
    // content-Edit — durch PostgreSQL MVCC garantiert, dass der zweite
    // UPDATE den kommittierten Status des ersten sieht (old.status='approved'),
    // sodass der E18-Trigger den content-Edit blockt.

    // Approved-Rezept (RLS-Bypass, submitted_by=null) — Athlet A darf
    // content nicht aendern, auch wenn es sein eigenes waere (nach approval
    // blockt E18). Deshalb Rezept ueber service_role auf pending setzen,
    // dann service_role approved, dann Athlet versucht content-Edit.
    const own = await insertRecipeSetup({ title: "RLS-Test-E18" });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // Service-Role approved (Admin-Entscheidung)
    const approve = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "approved" },
      prefer: "return=representation",
    });
    assert.equal(approve.ok, true, `Admin-Approve fehlgeschlagen: ${JSON.stringify(approve.data)}`);

    // Athlet versucht content-Edit -> E18-Trigger blockt
    const edit = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: athlete.token,
      body: { title: "Nach-Approval-Edit" },
    });
    assert.equal(
      edit.data?.length ?? 0,
      0,
      "Athlet konnte content nach Approval aendern (E18-Trigger)"
    );

    // Selber Versuch mit trainer-Token (nicht admin, nicht submitter)
    const trainerEdit = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: trainer.token,
      body: { title: "Trainer-Edit-Versuch" },
    });
    assert.equal(
      trainerEdit.data?.length ?? 0,
      0,
      "Trainer konnte content nach Approval aendern (E18-Trigger)"
    );
  });

  test("recipes: Admin UPDATE status — via service_role (kein athlete-is_admin-Account)", async (t) => {
    // Dieser Test prüft, dass das Status-Update ueber die admin-Policy
    // moeglich ist. Da kein Athlet-Admin-Account in den Test-Credentials
    // existiert, wird service_role als Stellvertreter genutzt (RLS-Bypass).
    if (recipesSkip()) return t.skip(recipesSkip());
    const own = await insertRecipeSetup({ title: "RLS-Test-Admin-Status" });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    // service_role=RLS-Bypass -> kein Test der RLS-Policy.
    // Der echte Admin-Pfad mit is_admin() kann nur mit einem echten
    // Admin-Account getestet werden (oder durch temporaeres Setzen von
    // profiles.is_admin ueber service_role). Letzteres ist moeglich,
    // aber aufwaendig und riskiert das Test-Env. Stattdessen dokumentiert:
    // die admin-Policy (using is_admin()) ist identisch zum Pattern aller
    // anderen Admin-Policies (feedback, proposals, session_formats) und
    // wird dort bereits in dieser Datei validiert.
    //
    // Hier nur: der technische Pfad (service_role approved) funktioniert.
    const approve = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "approved" },
      prefer: "return=representation",
    });
    assert.equal(
      approve.ok,
      true,
      `service_role Approve fehlgeschlagen: ${JSON.stringify(approve.data)}`
    );
    assert.equal(approve.data?.[0]?.status, "approved", "Status wurde nicht auf approved gesetzt");

    // Service-Role setzt rejection_reason und rejected (beides admin-only)
    const reject = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "rejected", rejection_reason: "Test via service_role" },
      prefer: "return=representation",
    });
    assert.equal(
      reject.ok,
      true,
      `service_role Reject fehlgeschlagen: ${JSON.stringify(reject.data)}`
    );
    assert.equal(reject.data?.[0]?.status, "rejected", "Status wurde nicht auf rejected gesetzt");
    assert.equal(
      reject.data?.[0]?.rejection_reason,
      "Test via service_role",
      "rejection_reason wurde nicht gesetzt"
    );
  });

  test("recipes: Nicht-Admin DELETE — 0 rows (admin-only)", async (t) => {
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());
    const own = await insertRecipeSetup({
      submitted_by: trainer.userId,
      title: "RLS-Test-Delete",
    });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    // Cleanup ueber service_role, falls der Athlet-DELETE nicht loescht
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
      }
    });

    const del = await rest("DELETE", `recipes?id=eq.${id}`, { token: trainer.token });
    assert.equal(del.ok, true);
    assert.equal(
      del.data?.length ?? 0,
      0,
      "Athlet konnte ein Rezept loeschen — Delete-Policy (admin only) greift nicht"
    );

    // Zeile ist noch da (service_role liest)
    const stillThere = await rest("GET", `recipes?id=eq.${id}&select=id`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      stillThere.data?.length ?? 0,
      1,
      "Rezept wurde trotz RLS-blockierten Athlet-DELETE entfernt"
    );
  });

  test("recipes: anon kann NICHT einfuegen (kein GRANT)", async (t) => {
    if (recipesSkip()) return t.skip(recipesSkip());
    const insert = await rest("POST", "recipes", {
      token: null,
      body: {
        source: "athlete",
        status: "pending",
        submitted_by: athlete.userId,
        title: "RLS-Test-Anon-Insert",
        meal_type: ["lunch"],
        servings: 2,
      },
    });
    assert.equal(insert.ok, false, "anon darf recipes nicht einfuegen (kein GRANT)");
    if (insert.ok && Array.isArray(insert.data) && insert.data[0]?.id) {
      cleanupTasks.push(async () => {
        if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
          await rest("DELETE", `recipes?id=eq.${insert.data[0].id}`, {
            token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          });
        }
      });
    }
  });

  // --- 11. meal_plan_entries (0064): plan_cards RLS pattern ---------------
  // Folgt dem gehärteten plan_cards-Pattern (Migration 0011):
  //   - Athlet: FOR ALL (insert/update/delete) auf eigene Zeilen
  //   - Coach: NUR UPDATE (0011 parity — kein INSERT/DELETE)
  //   - Viewer read: alle authenticated lesen alle Einträge
  //   - Anon: kein GRANT
  // Referenz-Recipe wird per service_role angelegt (RLS-Bypass), da
  // meal_plan_entries einen existierenden recipe_id-FK braucht.
  // Die getestete Zeile wird ueber den eigenen DELETE (Athlet) bereinigt;
  // das Referenz-Recipe ueber service_role (Athleten duerfen nicht loeschen).
  //
  // Service-Role vorausgesetzt: ohne sie kann kein Referenz-Recipe
  // angelegt werden. Der gesamte Block skipt dann.
  //
  // Wichtig (PostgREST-Verhalten): PATCH/DELETE auf fremde/unsichtbare Zeilen
  // liefern HTTP 200 mit data: [], keinen Fehler. `.ok` ist hier nur bei
  // INSERT und PATCH/DELETE auf EIGENE Zeilen verlaesslich (s. Kommentar beim
  // rest-Helfer im Dateikopf). Tests fuer fremde Updates prüfen
  // `data?.length` statt `.ok`.

  const mealPlanEntriesSkip = () =>
    !mealPlanEntriesTableReady
      ? "meal_plan_entries nicht lesbar — Migration 0064 vermutlich noch nicht eingespielt"
      : false;

  /** Legt ein Test-Rezept an (service_role, RLS-Bypass). */
  async function ensureMealPlanTestRecipe() {
    const insert = await rest("POST", "recipes", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: {
        source: "own",
        title: "RLS-Test-MPE-Rezept",
        meal_type: ["dinner"],
      },
    });
    assert.equal(
      insert.ok,
      true,
      `Test-Rezept-Insert (service_role) fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const recipeId = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `recipes?id=eq.${recipeId}`, {
        token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      });
      if (!del.ok)
        throw new Error(
          `meal_plan_entries-Test-Rezept ${recipeId} nicht geloescht: ${JSON.stringify(del.data)}`
        );
    });
    return recipeId;
  }

  const strangerSkip = () =>
    strangerUsable
      ? false
      : "Fremden-Identität (SUPABASE_ATHLETE2_*) fehlt, ist Admin oder Coach von Athlet 1 — Test übersprungen";

  // Jeder Body bekommt ein eigenes Datum: Testzeilen werden erst im after()-Hook
  // aufgeraeumt, ein gemeinsames (athlete_id, date, meal_slot) wuerde sich sonst
  // am unique-Constraint stossen. Tests, die genau diese Kollision brauchen,
  // setzen date explizit.
  let mealPlanDateCounter = 0;
  function nextMealPlanDate() {
    return new Date(Date.UTC(2027, 0, 4 + mealPlanDateCounter++)).toISOString().slice(0, 10);
  }

  /** Standard-Body fuer einen meal_plan_entry (ohne id/created_at/updated_at).
   *  over ueberschreibt einzelne Felder (z. B. meal_slot, servings, date). */
  function mealPlanEntryBody(recipeId, over = {}) {
    return {
      athlete_id: athlete.userId,
      date: nextMealPlanDate(),
      meal_slot: "breakfast",
      recipe_id: recipeId,
      servings: 1,
      ...over,
    };
  }

  /** Legt einen meal_plan_entry an, registriert das Loeschen im Cleanup. */
  async function insertMealPlanEntryRow(token, recipeId, over = {}) {
    const insert = await rest("POST", "meal_plan_entries", {
      token,
      body: mealPlanEntryBody(recipeId, over),
    });
    assert.equal(
      insert.ok,
      true,
      `meal_plan_entries-Insert fehlgeschlagen: ${JSON.stringify(insert.data)}`
    );
    const id = insert.data[0].id;
    cleanupTasks.push(async () => {
      const del = await rest("DELETE", `meal_plan_entries?id=eq.${id}`, { token: athlete.token });
      if (!del.ok)
        throw new Error(
          `meal_plan_entries-Testzeile ${id} nicht geloescht: ${JSON.stringify(del.data)}`
        );
    });
    return id;
  }

  test("meal_plan_entries: Athlet legt eigenen Eintrag an, liest ihn, aktualisiert ihn, loescht ihn", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    const id = await insertMealPlanEntryRow(athlete.token, recipeId);

    // Lesen
    const ownRead = await rest(
      "GET",
      `meal_plan_entries?id=eq.${id}&select=id,meal_slot,servings`,
      {
        token: athlete.token,
      }
    );
    assert.equal(ownRead.ok, true);
    assert.equal(ownRead.data.length, 1, "Athlet liest den eigenen meal_plan_entry nicht");
    assert.equal(ownRead.data[0].meal_slot, "breakfast");
    assert.equal(ownRead.data[0].servings, 1);

    // Aktualisieren (servings aendern)
    const update = await rest("PATCH", `meal_plan_entries?id=eq.${id}`, {
      token: athlete.token,
      body: { servings: 2 },
    });
    assert.equal(update.ok, true);
    assert.equal(update.data?.[0]?.servings, 2, "Athlet konnte servings nicht updaten");

    // Loeschen
    const del = await rest("DELETE", `meal_plan_entries?id=eq.${id}`, {
      token: athlete.token,
    });
    assert.equal(del.ok, true);
    assert.equal(del.data?.length ?? 0, 1, "Athlet konnte den eigenen Eintrag nicht loeschen");
  });

  test("meal_plan_entries: Coach UPDATE bestaetigt (0011 parity), INSERT verweigert, DELETE verweigert", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );
    if (!coachLinkOk) return t.skip(coachSkip());

    const recipeId = await ensureMealPlanTestRecipe();

    // INSERT als Coach (soll scheitern — 0011 parity, kein coach INSERT)
    const coachInsert = await rest("POST", "meal_plan_entries", {
      token: trainer.token,
      body: mealPlanEntryBody(recipeId),
    });
    assert.equal(
      coachInsert.ok,
      false,
      "Coach konnte einen meal_plan_entry fuer seinen Athleten anlegen — 0011 Parity verletzt"
    );

    // Als Athlet einen Eintrag anlegen, den der Coach updaten kann
    const id = await insertMealPlanEntryRow(athlete.token, recipeId);

    // UPDATE als Coach (muss gehen — 0011 parity)
    const coachUpdate = await rest("PATCH", `meal_plan_entries?id=eq.${id}`, {
      token: trainer.token,
      body: { servings: 3 },
    });
    assert.equal(
      coachUpdate.data?.length ?? 0,
      1,
      "Coach konnte den Eintrag seines Athleten nicht updaten (sollte 1 Zeile treffen)"
    );

    // DELETE als Coach (soll 0 rows — 0011 parity, kein coach DELETE)
    const coachDelete = await rest("DELETE", `meal_plan_entries?id=eq.${id}`, {
      token: trainer.token,
    });
    assert.equal(
      coachDelete.data?.length ?? 0,
      0,
      "Coach konnte den Eintrag seines Athleten loeschen — 0011 Parity verletzt"
    );

    // Eintrag noch da? (Athlet liest)
    const stillThere = await rest("GET", `meal_plan_entries?id=eq.${id}&select=id`, {
      token: athlete.token,
    });
    assert.equal(
      stillThere.data?.length ?? 0,
      1,
      "Eintrag wurde trotz blockiertem Coach-DELETE entfernt"
    );
  });

  test("meal_plan_entries: Athlet B kann A's Eintraege lesen (viewer) aber nicht schreiben", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (strangerSkip()) return t.skip(strangerSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    // Eintrag als Athlet A (der Test-Account) anlegen
    const id = await insertMealPlanEntryRow(athlete.token, recipeId);

    // Fremder (Athlet 2, kein Coach) liest den Eintrag von Athlet A
    const viewerRead = await rest("GET", `meal_plan_entries?id=eq.${id}&select=id,athlete_id`, {
      token: stranger.token,
    });
    assert.equal(viewerRead.ok, true);
    assert.equal(viewerRead.data.length, 1, "Athlet B (viewer) kann A's Eintrag nicht lesen");

    // Athlet B versucht A's Eintrag zu aendern (soll 0 rows)
    const viewerUpdate = await rest("PATCH", `meal_plan_entries?id=eq.${id}`, {
      token: stranger.token,
      body: { servings: 5 },
    });
    assert.equal(
      viewerUpdate.data?.length ?? 0,
      0,
      "Athlet B konnte A's Eintrag aendern — RLS (athlete_id = auth.uid()) greift nicht"
    );

    // Athlet B versucht A's Eintrag zu loeschen (soll 0 rows)
    const viewerDelete = await rest("DELETE", `meal_plan_entries?id=eq.${id}`, {
      token: stranger.token,
    });
    assert.equal(
      viewerDelete.data?.length ?? 0,
      0,
      "Athlet B konnte A's Eintrag loeschen — RLS greift nicht"
    );
  });

  test("meal_plan_entries: anon kann weder lesen noch schreiben (kein GRANT)", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein anon-INSERT-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();

    const anonRead = await rest("GET", "meal_plan_entries?select=id&limit=1", { token: null });
    assert.equal(anonRead.ok, false, "anon darf meal_plan_entries nicht lesen (kein GRANT)");

    const anonInsert = await rest("POST", "meal_plan_entries", {
      token: null,
      body: mealPlanEntryBody(recipeId),
    });
    assert.equal(anonInsert.ok, false, "anon darf meal_plan_entries nicht einfuegen (kein GRANT)");
  });

  test("meal_plan_entries: meal_slot-Check weist ungueltige Werte ab", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    const bad = await rest("POST", "meal_plan_entries", {
      token: athlete.token,
      body: mealPlanEntryBody(recipeId, { meal_slot: "fruehstueck" }),
    });
    assert.equal(
      bad.ok,
      false,
      "meal_slot='fruehstueck' haette am CHECK-Constraint scheitern muessen"
    );
    if (bad.ok && Array.isArray(bad.data) && bad.data[0]?.id) {
      cleanupTasks.push(async () => {
        await rest("DELETE", `meal_plan_entries?id=eq.${bad.data[0].id}`, { token: athlete.token });
      });
    }
  });

  test("meal_plan_entries: servings <= 0 wird vom CHECK-Constraint abgewiesen", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    const bad = await rest("POST", "meal_plan_entries", {
      token: athlete.token,
      body: mealPlanEntryBody(recipeId, { servings: 0 }),
    });
    assert.equal(
      bad.ok,
      false,
      "servings=0 haette am CHECK-Constraint (servings > 0) scheitern muessen"
    );
    if (bad.ok && Array.isArray(bad.data) && bad.data[0]?.id) {
      cleanupTasks.push(async () => {
        await rest("DELETE", `meal_plan_entries?id=eq.${bad.data[0].id}`, { token: athlete.token });
      });
    }
  });

  // Migration 0074: extra_servings (Gaeste-Portionen). Skipt, wenn die Spalte fehlt.
  async function extraServingsSkip() {
    const probe = await rest("GET", "meal_plan_entries?select=extra_servings&limit=1", {
      token: athlete.token,
    });
    return probe.ok
      ? false
      : "meal_plan_entries.extra_servings nicht lesbar — Migration 0074 vermutlich noch nicht eingespielt";
  }

  test("meal_plan_entries: extra_servings hat Standard 0 und laesst sich vom Athleten setzen", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );
    const skip = await extraServingsSkip();
    if (skip) return t.skip(skip);

    const recipeId = await ensureMealPlanTestRecipe();
    const id = await insertMealPlanEntryRow(athlete.token, recipeId);
    const read = await rest("GET", `meal_plan_entries?id=eq.${id}&select=servings,extra_servings`, {
      token: athlete.token,
    });
    assert.equal(read.ok, true);
    assert.equal(
      Number(read.data[0].extra_servings),
      0,
      "extra_servings muss standardmaessig 0 sein"
    );

    const update = await rest("PATCH", `meal_plan_entries?id=eq.${id}`, {
      token: athlete.token,
      body: { extra_servings: 4.5 },
    });
    assert.equal(update.ok, true);
    assert.equal(
      Number(update.data?.[0]?.extra_servings),
      4.5,
      "Athlet konnte extra_servings nicht setzen"
    );
    assert.equal(Number(update.data?.[0]?.servings), 1, "servings darf sich nicht aendern");
  });

  test("meal_plan_entries: extra_servings ausserhalb 0..20 wird vom CHECK-Constraint abgewiesen", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );
    const skip = await extraServingsSkip();
    if (skip) return t.skip(skip);

    const recipeId = await ensureMealPlanTestRecipe();
    for (const bad of [-1, 21]) {
      const res = await rest("POST", "meal_plan_entries", {
        token: athlete.token,
        body: mealPlanEntryBody(recipeId, { extra_servings: bad }),
      });
      assert.equal(
        res.ok,
        false,
        `extra_servings=${bad} haette am CHECK-Constraint scheitern muessen`
      );
      if (res.ok && Array.isArray(res.data) && res.data[0]?.id) {
        cleanupTasks.push(async () => {
          await rest("DELETE", `meal_plan_entries?id=eq.${res.data[0].id}`, {
            token: athlete.token,
          });
        });
      }
    }
  });

  test("meal_plan_entries: unique (athlete_id, date, meal_slot) verhindert doppelten Eintrag", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    // Selbes recipe fuer zwei unterschiedliche Slots (soll gehen)
    const date = nextMealPlanDate();
    await insertMealPlanEntryRow(athlete.token, recipeId, { meal_slot: "breakfast", date });

    // Zweiter Eintrag mit gleichem athlete_id, date, meal_slot (soll scheitern)
    const dup = await rest("POST", "meal_plan_entries", {
      token: athlete.token,
      body: mealPlanEntryBody(recipeId, { meal_slot: "breakfast", date }),
    });
    assert.equal(
      dup.ok,
      false,
      "Zweiter meal_plan_entry mit gleichem (athlete_id, date, meal_slot) haette am unique-Constraint scheitern muessen"
    );
    assert.equal(dup.data?.code, "23505", "Ablehnung muss vom unique-Constraint kommen (23505)");
    if (dup.ok && Array.isArray(dup.data) && dup.data[0]?.id) {
      cleanupTasks.push(async () => {
        await rest("DELETE", `meal_plan_entries?id=eq.${dup.data[0].id}`, { token: athlete.token });
      });
    }
  });

  test("meal_plan_entries: selbes recipe in zwei verschiedenen Slots ist erlaubt", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    const date = nextMealPlanDate();
    const id1 = await insertMealPlanEntryRow(athlete.token, recipeId, {
      meal_slot: "breakfast",
      date,
    });
    const id2 = await insertMealPlanEntryRow(athlete.token, recipeId, { meal_slot: "lunch", date });

    const both = await rest(
      "GET",
      `meal_plan_entries?id=in.(${id1},${id2})&select=id,meal_slot&order=meal_slot`,
      { token: athlete.token }
    );
    assert.equal(both.ok, true);
    assert.equal(
      both.data.length,
      2,
      "Beide Eintraege mit selbem recipe in verschiedenen Slots sollten sichtbar sein"
    );
  });

  test("meal_plan_entries: FK restrict auf recipes verhindert Loeschen eines referenzierten Rezepts", async (t) => {
    if (mealPlanEntriesSkip()) return t.skip(mealPlanEntriesSkip());
    if (!HAS_SERVICE_ROLE)
      return t.skip(
        "SUPABASE_SERVICE_ROLE_KEY fehlt in .env — ohne Referenz-Recipe kein Insert-Test"
      );

    const recipeId = await ensureMealPlanTestRecipe();
    await insertMealPlanEntryRow(athlete.token, recipeId);

    // Versuch, das referenzierte Rezept zu loeschen -> FK restrict
    const delRecipe = await rest("DELETE", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(
      delRecipe.ok,
      false,
      "Referenziertes Rezept wurde geloescht — FK on delete RESTRICT greift nicht"
    );
  });
  // --- 12. profiles.sex / intolerances (0059 -> 0068): owner-only Lese-/Schreibpfad ---
  // Migration 0059 legte die Spalten an, Migration 0068 öffnet den Lesepfad
  // (profiles_own) und den Schreibpfad (UPDATE-Grant) für den Eigentümer und gibt die
  // durch 0039 verlorenen Self-Service-Grants wieder frei. Basistabelle: weiterhin KEIN
  // select grant für sex/intolerances.
  //
  // Wichtig zum Verhalten: Nach 0068 hat jeder Athlet den Spalten-Grant, die Zeilen-
  // Policy (id = auth.uid()) filtert fremde Zeilen STILL aus — ein PATCH auf eine fremde
  // Zeile antwortet mit 200 und leerer Liste, NICHT mit 42501 (s. Kommentar bei rest()).
  // Fremden-Tests schreiben deshalb einen UNGÜLTIGEN Wert ('x'): Ist die Zeilen-Policy
  // kaputt, scheitert der Test am Check (23514), und es landet nie ein Wert im echten Profil.
  // Alle Schreibtests merken sich die Originalwerte und stellen sie wieder her.

  const sexPath = { checked: false, ready: false };
  /** Ist 0068 eingespielt? (profiles_own liefert sex/intolerances) */
  async function sexPathReady() {
    if (!sexPath.checked) {
      const probe = await rest(
        "GET",
        `profiles_own?id=eq.${athlete.userId}&select=sex,intolerances`,
        {
          token: athlete.token,
        }
      );
      sexPath.ready = probe.ok;
      sexPath.checked = true;
    }
    return sexPath.ready;
  }
  const SEX_PATH_MISSING =
    "Migration 0068 (profiles_own mit sex/intolerances, UPDATE-Grant) noch nicht eingespielt";

  test("profiles: sex/intolerances sind weder für den Eigentümer noch für anon über die Basistabelle lesbar", async () => {
    const own = await rest("GET", `profiles?id=eq.${athlete.userId}&select=id,sex,intolerances`, {
      token: athlete.token,
    });
    assert.equal(
      own.ok,
      false,
      "Eigentümer darf sex/intolerances nicht aus der Basistabelle lesen (kein Spalten-Grant)"
    );
    const anon = await rest("GET", `profiles?id=eq.${athlete.userId}&select=id,sex,intolerances`, {
      token: null,
    });
    assert.equal(anon.ok, false, "anon darf sex/intolerances nicht lesen");
  });

  test("profiles: ein Fremder kann sex/intolerances eines anderen Athleten nicht über die Basistabelle lesen", async (t) => {
    if (strangerSkip()) return t.skip(strangerSkip());
    const read = await rest("GET", `profiles?id=eq.${athlete.userId}&select=id,sex,intolerances`, {
      token: stranger.token,
    });
    assert.equal(
      read.ok,
      false,
      "Fremder darf sex/intolerances von Athlet 1 nicht lesen (kein select grant auf Basistabelle)"
    );
  });

  test("profiles_own führt sex/intolerances für den Eigentümer (0068), profiles_visible nicht", async (t) => {
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    const ownView = await rest("GET", `profiles_own?id=eq.${athlete.userId}&select=*`, {
      token: athlete.token,
    });
    assert.equal(
      ownView.ok,
      true,
      `profiles_own-Read fehlgeschlagen: ${JSON.stringify(ownView.data)}`
    );
    const ownRow = ownView.data?.[0];
    assert.ok(ownRow, "profiles_own führt die eigene Zeile");
    assert.ok("sex" in ownRow, "profiles_own muss sex ausliefern (0068)");
    assert.ok("intolerances" in ownRow, "profiles_own muss intolerances ausliefern (0068)");

    const visView = await rest("GET", `profiles_visible?id=eq.${athlete.userId}&select=*`, {
      token: athlete.token,
    });
    assert.equal(
      visView.ok,
      true,
      `profiles_visible-Read fehlgeschlagen: ${JSON.stringify(visView.data)}`
    );
    const visRow = visView.data?.[0];
    assert.ok(visRow, "profiles_visible führt die eigene Zeile");
    for (const col of ["sex", "intolerances"]) {
      assert.equal(col in visRow, false, `profiles_visible darf ${col} nicht ausliefern`);
    }
  });

  test("profiles_own: ein Fremder sieht die Gesundheitsdaten eines anderen Athleten nicht", async (t) => {
    if (strangerSkip()) return t.skip(strangerSkip());
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    const read = await rest("GET", `profiles_own?id=eq.${athlete.userId}&select=sex,intolerances`, {
      token: stranger.token,
    });
    assert.equal(read.ok, true);
    assert.equal(
      read.data?.length ?? 0,
      0,
      "profiles_own filtert auf auth.uid(): der Fremde darf die Zeile von Athlet 1 nicht sehen"
    );
  });

  test("profiles: Eigentümer kann gültige sex/intolerances-Werte schreiben, Originalwerte werden wiederhergestellt", async (t) => {
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    const before = await rest(
      "GET",
      `profiles_own?id=eq.${athlete.userId}&select=sex,intolerances`,
      {
        token: athlete.token,
      }
    );
    assert.equal(before.ok, true);
    const original = {
      sex: before.data[0].sex ?? null,
      intolerances: before.data[0].intolerances ?? [],
    };
    // return=minimal: der rest()-Default return=representation liest die geschriebene
    // Zeile per RETURNING zurück — dafür fehlt auf der Basistabelle bewusst das
    // SELECT-Grant für sex/intolerances (42501). Die App schreibt ebenfalls ohne
    // Rückgabe (204). Das Ergebnis wird deshalb über profiles_own geprüft.
    cleanupTasks.push(async () => {
      await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: original,
        prefer: "return=minimal",
      });
    });

    const upd = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { sex: "m", intolerances: ["gluten"] },
      prefer: "return=minimal",
    });
    assert.equal(
      upd.ok,
      true,
      `UPDATE auf sex/intolerances muss gelingen: ${JSON.stringify(upd.data)}`
    );
    const read = await rest("GET", `profiles_own?id=eq.${athlete.userId}&select=sex,intolerances`, {
      token: athlete.token,
    });
    assert.equal(read.data[0].sex, "m", "die eigene Zeile wurde geändert");
    assert.deepEqual(read.data[0].intolerances, ["gluten"]);

    const restore = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: original,
      prefer: "return=minimal",
    });
    assert.equal(
      restore.ok,
      true,
      `Originalwerte wiederherstellen: ${JSON.stringify(restore.data)}`
    );
  });

  test("profiles: ungültiger sex-Wert wird vom Check abgelehnt (23514, nicht 42501)", async (t) => {
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    // return=minimal: ohne RETURNING greift nur der Check, nicht das fehlende SELECT-Grant.
    const upd = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { sex: "x" },
      prefer: "return=minimal",
    });
    assert.equal(upd.ok, false, "UPDATE auf profiles.sex='x' muss scheitern");
    assert.equal(
      upd.data?.code,
      "23514",
      `Ablehnung muss am Check liegen (23514), nicht am Grant: ${JSON.stringify(upd.data)}`
    );
  });

  test("profiles: ein Fremder kann sex/intolerances eines anderen Athleten nicht ändern (Zeilen-Policy: 0 Zeilen)", async (t) => {
    if (strangerSkip()) return t.skip(strangerSkip());
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    // return=minimal: Trifft die Policy 0 Zeilen, gibt PostgREST 204 zurück und der Check
    // läuft nie. Wäre die Zeile für den Fremden beschreibbar, scheiterte der Test am Check
    // (23514, ok=false) — der Wert 'x' kann also nie im echten Profil landen.
    const upd = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: stranger.token,
      body: { sex: "x" }, // absichtlich ungültig: kann nie im echten Profil landen
      prefer: "return=minimal",
    });
    assert.equal(
      upd.ok,
      true,
      `Zeilen-Policy muss still filtern (204, kein Treffer), nicht am Check scheitern: ${JSON.stringify(upd.data)}`
    );
  });

  test("profiles: anon kann sex/intolerances weder lesen noch schreiben", async () => {
    const read = await rest("GET", `profiles?id=eq.${athlete.userId}&select=id,sex,intolerances`, {
      token: null,
    });
    assert.equal(read.ok, false, "anon darf sex/intolerances nicht lesen");
    const upd = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: null,
      body: { sex: "x" },
    });
    assert.equal(upd.ok, false, "anon darf profiles.sex nicht updaten");
    const view = await rest("GET", `profiles_own?select=sex`, { token: null });
    assert.equal(view.ok, false, "anon darf profiles_own nicht lesen (kein GRANT)");
  });

  test("profiles: die durch 0039 verlorenen Self-Service-Spalten sind für den Eigentümer wieder schreibbar (0068)", async (t) => {
    if (!(await sexPathReady())) return t.skip(SEX_PATH_MISSING);
    const cols = [
      "ladder_progression_enabled",
      "units_preference",
      "ftp_public",
      "plan_offset_weeks",
    ];
    const read = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=${cols.join(",")}`,
      {
        token: athlete.token,
      }
    );
    assert.equal(read.ok, true, `profiles_visible-Read: ${JSON.stringify(read.data)}`);
    const row = read.data?.[0];
    assert.ok(row, "eigene Zeile in profiles_visible");
    for (const col of cols) {
      // gleicher Wert zurückgeschrieben: ändert nichts, beweist nur den Grant
      const upd = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { [col]: row[col] },
        prefer: "return=minimal",
      });
      assert.equal(
        upd.ok,
        true,
        `${col} muss für den Eigentümer schreibbar sein (vor 0068: 42501): ${JSON.stringify(upd.data)}`
      );
    }
  });

  // --- 13. recipe-images Bucket (0065) -------------------------------------
  // Privater Bucket. INSERT: nur unter eigenem Prefix (auth.uid()) oder als
  // Admin. SELECT: alle authenticated, anon nichts. DELETE: nur Admin, kein
  // UPDATE (kein Überschreiben). Cleanup der Testobjekte über service_role.

  const STORAGE_BASE = `${SUPABASE_URL}/storage/v1`;
  // 1x1-PNG, reicht für die erlaubten mime types
  const TINY_PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
    "base64"
  );
  let recipeImagesBucketReady = false;

  async function storage(method, path, { token = null, body, contentType } = {}) {
    const headers = {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token ?? SUPABASE_ANON_KEY}`,
    };
    if (contentType) headers["Content-Type"] = contentType;
    const res = await fetch(`${STORAGE_BASE}/${path}`, { method, headers, body });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = text;
    }
    return { status: res.status, ok: res.ok, data };
  }

  /** Lädt TINY_PNG unter recipe-images/<path> hoch und merkt das Aufräumen vor. */
  async function uploadRecipeImage(token, path) {
    const res = await storage("POST", `object/recipe-images/${path}`, {
      token,
      body: TINY_PNG,
      contentType: "image/png",
    });
    cleanupTasks.push(async () => {
      if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
        await storage("DELETE", `object/recipe-images/${path}`, {
          token: ENV.SUPABASE_SERVICE_ROLE_KEY,
        });
      }
    });
    return res;
  }

  const recipeImagesSkip = () => {
    if (!HAS_SERVICE_ROLE)
      return "SUPABASE_SERVICE_ROLE_KEY fehlt — ohne Aufräumpfad keine Storage-Tests";
    if (!recipeImagesBucketReady)
      return "Bucket recipe-images nicht vorhanden — Migration 0065 vermutlich noch nicht eingespielt";
    return false;
  };

  const imgPath = (userId, label) => `${userId}/rls-test-${label}-${Date.now()}.png`;

  test("recipe-images: Bucket existiert und ist privat (0065 eingespielt?)", async (t) => {
    if (!HAS_SERVICE_ROLE) return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt");
    const bucket = await storage("GET", "bucket/recipe-images", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    if (!bucket.ok) {
      console.warn(
        "Bucket recipe-images fehlt auf dashboard-dev — Migration 0065 noch nicht eingespielt, Bucket-Tests übersprungen"
      );
      recipeImagesBucketReady = false;
      return;
    }
    recipeImagesBucketReady = true;
    assert.equal(bucket.data?.public, false, "recipe-images muss privat sein");
  });

  test("recipe-images: Nicht-Admin darf unter dem eigenen Prefix hochladen", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Account ist Admin");
    const up = await uploadRecipeImage(trainer.token, imgPath(trainer.userId, "own"));
    assert.equal(up.ok, true, `Upload unter eigenem Prefix: ${JSON.stringify(up.data)}`);
  });

  test("recipe-images: Nicht-Admin darf NICHT unter fremdem Prefix hochladen", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Account ist Admin");
    const up = await uploadRecipeImage(trainer.token, imgPath(athlete.userId, "foreign"));
    assert.equal(
      up.ok,
      false,
      "Upload unter dem Prefix eines anderen Athleten muss scheitern (WITH CHECK)"
    );
  });

  test("recipe-images: anon darf weder hochladen noch lesen", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Account ist Admin");
    const up = await uploadRecipeImage(null, imgPath(trainer.userId, "anon"));
    assert.equal(up.ok, false, "anon darf nicht hochladen");

    const path = imgPath(trainer.userId, "anon-read");
    const seeded = await uploadRecipeImage(trainer.token, path);
    assert.equal(seeded.ok, true, `Testobjekt anlegen: ${JSON.stringify(seeded.data)}`);
    const anonRead = await storage("GET", `object/authenticated/recipe-images/${path}`, {
      token: null,
    });
    assert.equal(anonRead.ok, false, "anon darf nicht lesen");
    const publicRead = await storage("GET", `object/public/recipe-images/${path}`, { token: null });
    assert.equal(
      publicRead.ok,
      false,
      "Bucket ist privat — der public-Pfad darf kein Bild liefern"
    );
  });

  test("recipe-images: jeder eingeloggte Athlet darf Bilder lesen (SELECT using bucket_id)", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (strangerSkip()) return t.skip(strangerSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Account ist Admin");
    const path = imgPath(trainer.userId, "read-all");
    const seeded = await uploadRecipeImage(trainer.token, path);
    assert.equal(seeded.ok, true, `Testobjekt anlegen: ${JSON.stringify(seeded.data)}`);
    const read = await storage("GET", `object/authenticated/recipe-images/${path}`, {
      token: stranger.token,
    });
    assert.equal(read.ok, true, `Fremder muss das Bild lesen können: ${read.status}`);
  });

  test("recipe-images: Nicht-Admin darf eigene Bilder NICHT löschen oder überschreiben", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Account ist Admin");
    const path = imgPath(trainer.userId, "nodelete");
    const seeded = await uploadRecipeImage(trainer.token, path);
    assert.equal(seeded.ok, true, `Testobjekt anlegen: ${JSON.stringify(seeded.data)}`);

    await storage("DELETE", `object/recipe-images/${path}`, { token: trainer.token });
    const still = await storage("GET", `object/authenticated/recipe-images/${path}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(still.ok, true, "Objekt wurde trotz fehlender DELETE-Policy entfernt");

    // Überschreiben (upsert) braucht eine UPDATE-Policy — es gibt keine
    const overwrite = await storage("PUT", `object/recipe-images/${path}`, {
      token: trainer.token,
      body: TINY_PNG,
      contentType: "image/png",
    });
    assert.equal(overwrite.ok, false, "Überschreiben darf nicht gehen (keine UPDATE-Policy)");
  });

  test("recipe-images: Admin darf unter fremdem Prefix hochladen", async (t) => {
    if (recipeImagesSkip()) return t.skip(recipeImagesSkip());
    if (!testAthleteIsAdmin) return t.skip("Test-Athlet ist kein Admin — Admin-Pfad nicht prüfbar");
    const up = await uploadRecipeImage(athlete.token, imgPath(trainer.userId, "admin"));
    assert.equal(up.ok, true, `Admin-Upload unter fremdem Prefix: ${JSON.stringify(up.data)}`);
  });

  // --- 14. recipe_votes: Self-Vote (Edge Case aus Issue #21) ----------------
  // Ursprünglich erlaubt (Votes = reine Meinung ohne Approval-Effekt). Seit 0076
  // (Fahrplan 30 B4) lehnt der Trigger recipe_votes_check_rules einen Daumen auf das
  // eigene Rezept ab — bewusste Verschärfung, dieser Test hält sie fest.

  test("recipe_votes: Self-Vote auf eigenes pending-Rezept wird abgelehnt (0076)", async (t) => {
    if (!recipeVotesTableReady || !recipesTableReady)
      return t.skip("recipes/recipe_votes nicht lesbar — Migration fehlt");
    if (!HAS_SERVICE_ROLE) return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const recipe = await insertRecipeSetup({ title: "RLS-Test-Self-Vote" });
    assert.equal(recipe.ok, true, `Rezept anlegen: ${JSON.stringify(recipe.data)}`);
    const recipeId = recipe.data[0].id;
    // Rezept-Löschung räumt die Votes per ON DELETE CASCADE mit auf
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${recipeId}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
    });
    const vote = await rest("POST", "recipe_votes", {
      token: athlete.token,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, vote: "up" },
    });
    assert.equal(vote.ok, false, "Self-Vote hätte am Trigger scheitern müssen");
    assert.match(vote.data?.message ?? "", /own recipe/);
  });

  // --- 15. recipes.external_id eindeutig (0066) + Seed-Skript gegen die echte DB ---
  // Regressionstests: scripts/seed-own-recipes.js schreibt per PostgREST-Upsert
  // (on_conflict=external_id). Ohne UNIQUE-Constraint scheitert das mit 42P10 —
  // ein Fake-fetch in den Skript-Tests kann das nicht sehen, nur die echte DB.
  // E18 (Trigger recipes_check_content_update) sperrt zudem Inhaltsänderungen an
  // freigegebenen Rezepten, auch für service_role: das Skript geht deshalb für
  // Änderungen den Admin-Weg (pending -> ändern -> approved).

  const recipesSeedSkip = () => {
    if (!recipesTableReady) return "recipes nicht lesbar — Migration 0060/0062 fehlt";
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return "SUPABASE_SERVICE_ROLE_KEY fehlt — kein Schreib-/Aufräumpfad";
    return false;
  };

  test("recipes: external_id ist eindeutig — Upsert aktualisiert nicht duplizierend, geänderter Inhalt wird von E18 abgelehnt (0066)", async (t) => {
    if (recipesSeedSkip()) return t.skip(recipesSeedSkip());
    const service = ENV.SUPABASE_SERVICE_ROLE_KEY;
    const externalId = `own-rls-test-${Date.now()}`;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?external_id=eq.${externalId}`, { token: service });
    });
    const row = (title) => ({
      source: "own",
      external_id: externalId,
      status: "approved",
      title,
      meal_type: ["lunch"],
      servings: 1,
    });
    const upsert = (title) =>
      rest("POST", "recipes?on_conflict=external_id", {
        token: service,
        body: [row(title)],
        prefer: "resolution=merge-duplicates,return=representation",
      });

    const first = await upsert("RLS-Test-Upsert");
    if (first.data?.code === "42P10") {
      return t.skip("Migration 0066 (UNIQUE auf recipes.external_id) noch nicht eingespielt");
    }
    assert.equal(first.ok, true, `erster Upsert: ${JSON.stringify(first.data)}`);
    const again = await upsert("RLS-Test-Upsert"); // gleicher Inhalt
    assert.equal(again.ok, true, `zweiter Upsert (gleicher Inhalt): ${JSON.stringify(again.data)}`);
    const read = await rest("GET", `recipes?external_id=eq.${externalId}&select=id`, {
      token: service,
    });
    assert.equal(read.data?.length, 1, "derselbe external_id darf nur eine Zeile ergeben");

    const changed = await upsert("RLS-Test-Upsert-geaendert");
    assert.equal(
      changed.ok,
      false,
      "geänderter Inhalt an freigegebenem Rezept muss von E18 abgelehnt werden"
    );
    assert.equal(changed.data?.code, "P0001");
    assert.match(changed.data?.message ?? "", /E18/);
  });

  test("seed-own-recipes (echtes Skript, echte DB): neu -> unverändert -> geändert (pending-Weg), ID und Status bleiben stabil", async (t) => {
    if (recipesSeedSkip()) return t.skip(recipesSeedSkip());
    const service = ENV.SUPABASE_SERVICE_ROLE_KEY;
    const { seedOwnRecipes } = await import("../scripts/seed-own-recipes.js");
    const { titleToSlug } = await import("../scripts/lib/validate-recipe.js");
    const silent = { info() {}, warn() {}, error() {}, summary() {} };

    const title = `RLS-Test Seed ${Date.now()}`;
    const externalId = `own-${titleToSlug(title)}`;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?external_id=eq.${externalId}`, { token: service });
    });
    const recipe = (containsTags) => ({
      title,
      meal_type: ["lunch"],
      diet_tags: ["veg"],
      contains_tags: containsTags,
      servings: 1,
      ingredients: [{ name: "Testzutat", amount: 1, unit: "Stück", category: "Sonstiges" }],
      instructions: [{ text: "Testschritt" }],
    });
    const run = (recipes) =>
      seedOwnRecipes({
        recipes,
        apply: true,
        supabaseUrl: SUPABASE_URL,
        serviceRoleKey: service,
        log: silent,
      });
    const read = async () => {
      const r = await rest(
        "GET",
        `recipes?external_id=eq.${externalId}&select=id,status,contains_tags,title`,
        { token: service }
      );
      return r.data?.[0];
    };

    const first = await run([recipe([])]);
    if (!first.ok && first.errorCount > 0 && first.insertedCount === 0) {
      return t.skip("Seed schreibt nicht (Migration 0066 vermutlich noch nicht eingespielt)");
    }
    assert.equal(first.ok, true);
    assert.equal(first.insertedCount, 1);
    const afterInsert = await read();
    assert.equal(afterInsert.status, "approved");

    const second = await run([recipe([])]);
    assert.equal(second.ok, true);
    assert.equal(second.unchangedCount, 1, "gleicher Inhalt darf nichts schreiben");

    const third = await run([recipe(["gluten"])]); // Korrektur einer Allergen-Angabe
    assert.equal(third.ok, true, JSON.stringify(third));
    assert.equal(third.updatedCount, 1);
    const afterUpdate = await read();
    assert.equal(afterUpdate.id, afterInsert.id, "die Rezept-ID muss stabil bleiben");
    assert.equal(afterUpdate.status, "approved", "nach der Änderung wieder freigegeben");
    assert.deepEqual(afterUpdate.contains_tags, ["gluten"]);
  });

  // --- 16. recipes: Service-Rolle darf Inhalt ändern (0069, Fahrplan 25 S1b) ---
  // admin-api (PUT /api/recipes/:id) schreibt mit dem Service-Key (kein sub).
  // 0069 nimmt dafür nur die Einreicher-Prüfung des E18-Triggers aus; die
  // Statusregel (Inhalt nur bei pending) gilt weiter für ALLE Rollen.

  test("recipes: service_role ändert Inhalt eines fremden pending-Rezepts (0069), nach Freigabe weiter gesperrt (E18)", async (t) => {
    if (recipesSeedSkip()) return t.skip(recipesSeedSkip());
    const service = ENV.SUPABASE_SERVICE_ROLE_KEY;
    const own = await insertRecipeSetup({ title: "RLS-Test-0069" });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, { token: service });
    });

    const edit = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: service,
      body: { title: "RLS-Test-0069-geaendert", servings: 3 },
    });
    if (/only the submitter/.test(edit.data?.message ?? "")) {
      return t.skip(
        "Migration 0069 (Service-Rolle im Trigger recipes_check_content_update) noch nicht eingespielt"
      );
    }
    assert.equal(edit.ok, true, `service_role-Inhaltsänderung: ${JSON.stringify(edit.data)}`);
    assert.equal(edit.data?.[0]?.title, "RLS-Test-0069-geaendert");
    assert.equal(edit.data?.[0]?.submitted_by, athlete.userId, "Einreicher bleibt unverändert");

    const approve = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: service,
      body: { status: "approved" },
    });
    assert.equal(approve.ok, true, JSON.stringify(approve.data));
    const afterApproval = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: service,
      body: { title: "RLS-Test-0069-nach-Freigabe" },
    });
    assert.equal(afterApproval.ok, false, "E18 gilt auch für service_role nach der Freigabe");
    assert.match(afterApproval.data?.message ?? "", /E18/);
  });

  test("recipes: Trainer (kein Einreicher) ändert fremdes pending-Rezept weiterhin NICHT (0069 öffnet nur service_role)", async (t) => {
    if (nonAdminActorSkip()) return t.skip(nonAdminActorSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const own = await insertRecipeSetup({ title: "RLS-Test-0069-fremd" });
    if (!own.ok) return t.skip("Eigenes pending-Rezept anlegen fehlgeschlagen");
    const id = own.data[0].id;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
    });
    const edit = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: trainer.token,
      body: { title: "Trainer-Versuch" },
    });
    assert.equal(edit.data?.length ?? 0, 0, "Nicht-Einreicher darf Inhalt nicht ändern");
    const read = await rest("GET", `recipes?id=eq.${id}&select=title`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(read.data?.[0]?.title, "RLS-Test-0069-fremd");
  });

  // --- 18. verifizierte Autoren + RLS-Sperre (0071, Fahrplan 29 V1) -------
  // Geprüft: das Flag setzt nur der Dienst; die Sofort-Freigabe (approved beim Insert) und das
  // Ändern freigegebener Rezepte gehen nur über den Dienst UND nur für (noch) verifizierte
  // Autoren; Athleten bleiben überall gesperrt; die Hilfsfunktion ruft nur der Dienst auf.
  // Voraussetzung: SUPABASE_SERVICE_ROLE_KEY. Das Flag des Test-Athleten wird im Cleanup
  // auf den Ausgangswert zurückgesetzt.

  let verifiedColumnReady = false;

  test("verified-author: Spalte vorhanden (0071 eingespielt?)", async () => {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) return;
    const probe = await rest("GET", `profiles?id=eq.${athlete.userId}&select=is_verified_author`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    verifiedColumnReady = probe.ok;
  });

  const verifiedSkip = () => {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) return "SUPABASE_SERVICE_ROLE_KEY fehlt in .env";
    if (recipesSkip()) return recipesSkip();
    if (!verifiedColumnReady)
      return "profiles.is_verified_author nicht lesbar — Migration 0071 vermutlich noch nicht eingespielt";
    return false;
  };

  const SERVICE = () => ({ token: ENV.SUPABASE_SERVICE_ROLE_KEY });
  const deleteRecipeLater = (id) =>
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, SERVICE());
    });

  test("verified-author: Athlet kann das Flag weder setzen noch an der Basistabelle lesen", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    const original = (
      await rest("GET", `profiles?id=eq.${athlete.userId}&select=is_verified_author`, SERVICE())
    ).data?.[0]?.is_verified_author;

    const set = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { is_verified_author: true },
    });
    assert.equal(
      set.ok,
      false,
      `Setzen muss an den Spaltenrechten scheitern: ${JSON.stringify(set.data)}`
    );
    const read = await rest("GET", `profiles?id=eq.${athlete.userId}&select=is_verified_author`, {
      token: athlete.token,
    });
    assert.equal(
      read.ok,
      false,
      "Basistabelle: kein Select-Recht auf die Spalte für authenticated"
    );

    const after = await rest(
      "GET",
      `profiles?id=eq.${athlete.userId}&select=is_verified_author`,
      SERVICE()
    );
    assert.equal(
      after.data?.[0]?.is_verified_author,
      original,
      "Flag darf sich nicht geändert haben"
    );
  });

  test("verified-author: Athlet liest den eigenen Status über profiles_visible, der Coach den seiner Athleten, anon nichts", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    const set = await setVerifiedAuthor(athlete.userId, true);
    assert.equal(set.ok, true, `service_role setzt das Flag: ${JSON.stringify(set.data)}`);

    const own = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=is_verified_author`,
      {
        token: athlete.token,
      }
    );
    assert.equal(own.data?.[0]?.is_verified_author, true, "Athlet sieht den eigenen Status");

    if (coachLinkOk) {
      const viaCoach = await rest(
        "GET",
        `profiles_visible?id=eq.${athlete.userId}&select=is_verified_author`,
        {
          token: trainer.token,
        }
      );
      assert.equal(
        viaCoach.data?.[0]?.is_verified_author,
        true,
        "Coach sieht den Status seines Athleten"
      );
    }

    const anon = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=is_verified_author`,
      {
        token: null,
      }
    );
    assert.equal(anon.ok, false, "anon hat keinen Zugriff auf profiles_visible");
  });

  test("verified-author: die Hilfsfunktion is_verified_author() ruft nur der Dienst auf", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    const body = { p_profile_id: athlete.userId };
    const asAthlete = await rest("POST", "rpc/is_verified_author", { token: athlete.token, body });
    assert.equal(asAthlete.ok, false, "authenticated darf die Funktion nicht aufrufen");
    const asAnon = await rest("POST", "rpc/is_verified_author", { token: null, body });
    assert.equal(asAnon.ok, false, "anon darf die Funktion nicht aufrufen");
    const asService = await rest("POST", "rpc/is_verified_author", { ...SERVICE(), body });
    assert.equal(asService.ok, true, `Dienst ruft sie auf: ${JSON.stringify(asService.data)}`);
    assert.equal(typeof asService.data, "boolean");
  });

  test("verified-author: Nicht-Verifizierter — der Dienst darf approved NICHT einfügen, pending schon", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    await setVerifiedAuthor(athlete.userId, false);

    const approved = await insertRecipeSetup({
      title: "RLS-Test-0071-Nicht-Verifiziert",
      status: "approved",
    });
    if (approved.ok) deleteRecipeLater(approved.data[0].id);
    assert.equal(approved.ok, false, "Sofort-Freigabe nur für verifizierte Autoren (Trigger)");
    assert.match(
      JSON.stringify(approved.data),
      /status = 'pending'/,
      "Fehlertext des Triggers erwartet"
    );

    const pending = await insertRecipeSetup({ title: "RLS-Test-0071-Pending" });
    assert.equal(pending.ok, true, `pending bleibt möglich: ${JSON.stringify(pending.data)}`);
    deleteRecipeLater(pending.data[0].id);
    assert.equal(pending.data[0].status, "pending");
  });

  test("verified-author: Verifizierter — der Dienst fügt sofort approved ein, alle Athleten lesen es", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    await setVerifiedAuthor(athlete.userId, true);

    const created = await insertRecipeSetup({
      title: "RLS-Test-0071-Sofort-Freigabe",
      status: "approved",
    });
    assert.equal(
      created.ok,
      true,
      `Sofort-Freigabe für Verifizierte: ${JSON.stringify(created.data)}`
    );
    const id = created.data[0].id;
    deleteRecipeLater(id);
    assert.equal(created.data[0].status, "approved");

    const seenByTrainer = await rest("GET", `recipes?id=eq.${id}&select=status`, {
      token: trainer.token,
    });
    assert.equal(
      seenByTrainer.data?.[0]?.status,
      "approved",
      "Freigegebenes Rezept ist für alle lesbar"
    );
  });

  test("verified-author: Ändern eines approved-Rezepts nur Dienst + verifiziert; Athlet nie; nach Entzug wieder gesperrt (E18)", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    await setVerifiedAuthor(athlete.userId, true);
    const created = await insertRecipeSetup({ title: "RLS-Test-0071-Aendern", status: "approved" });
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const id = created.data[0].id;
    deleteRecipeLater(id);

    const byService = await rest("PATCH", `recipes?id=eq.${id}`, {
      ...SERVICE(),
      body: { title: "RLS-Test-0071-Geaendert" },
    });
    assert.equal(
      byService.ok,
      true,
      `Dienst ändert das Rezept eines Verifizierten: ${JSON.stringify(byService.data)}`
    );
    assert.equal(byService.data?.[0]?.title, "RLS-Test-0071-Geaendert");
    assert.equal(byService.data?.[0]?.status, "approved", "Status bleibt freigegeben");

    // Nicht-Admin-Identität: der Test-Athlet ist auf dashboard-dev Admin (recipes_update_status_admin
    // erlaubt Admins das Ändern); dort prüft der Trainer die Sperre, sonst der Einreicher selbst.
    const nonAdmin = testAthleteIsAdmin ? trainer : athlete;
    const byAthlete = await rest("PATCH", `recipes?id=eq.${id}`, {
      token: nonAdmin.token,
      body: { title: "RLS-Test-0071-Athlet" },
    });
    assert.equal(
      byAthlete.data?.length ?? 0,
      0,
      "Ein Nicht-Admin ändert nie direkt (keine UPDATE-Policy)"
    );

    // Entzug (V-5): das Rezept bleibt approved, ist aber für den Dienst wieder gesperrt
    await setVerifiedAuthor(athlete.userId, false);
    const afterRevoke = await rest("PATCH", `recipes?id=eq.${id}`, {
      ...SERVICE(),
      body: { title: "RLS-Test-0071-Nach-Entzug" },
    });
    assert.equal(afterRevoke.ok, false, "Nach dem Entzug greift E18 wieder");
    assert.match(JSON.stringify(afterRevoke.data), /E18/);

    const readBack = await rest("GET", `recipes?id=eq.${id}&select=title,status`, SERVICE());
    assert.equal(readBack.data?.[0]?.title, "RLS-Test-0071-Geaendert");
    assert.equal(
      readBack.data?.[0]?.status,
      "approved",
      "Das Rezept bleibt nach dem Entzug freigegeben"
    );
  });

  test("verified-author: Rezept ohne Einreicher (Seed, source=own) bleibt auch für den Dienst unveränderlich", async (t) => {
    if (verifiedSkip()) return t.skip(verifiedSkip());
    await setVerifiedAuthor(athlete.userId, true); // irrelevant für Rezepte ohne submitted_by
    const seed = await rest("POST", "recipes", {
      ...SERVICE(),
      body: {
        source: "own",
        status: "approved",
        title: "RLS-Test-0071-Seed",
        meal_type: ["lunch"],
        servings: 1,
        external_id: `rls-0071-${Date.now()}`,
      },
    });
    assert.equal(seed.ok, true, JSON.stringify(seed.data));
    const id = seed.data[0].id;
    deleteRecipeLater(id);

    const change = await rest("PATCH", `recipes?id=eq.${id}`, {
      ...SERVICE(),
      body: { title: "RLS-Test-0071-Seed-Geaendert" },
    });
    assert.equal(change.ok, false, "Seed-Rezepte bleiben nach der Freigabe unveränderlich (E18)");
  });

  // --- 17. ingredient_requests (0070, Fahrplan 25 S1b) --------------------------
  // Athlet legt eigene an; Admin liest alle, Nicht-Admin nur die eigenen;
  // kein UPDATE/DELETE für authenticated; anon nichts; höchstens 20 je Athlet.

  const IR_PREFIX = "RLS-Test-Zutat";
  let ingredientRequestsReady = false;

  test("ingredient_requests: Tabelle ist lesbar (0070 eingespielt?)", async () => {
    const probe = await rest("GET", "ingredient_requests?select=id&limit=1", {
      token: athlete.token,
    });
    ingredientRequestsReady = probe.ok;
    if (!probe.ok) {
      console.warn(
        "Migration 0070_ingredient_requests.sql noch nicht in dashboard-dev eingespielt — ingredient_requests-Tests übersprungen"
      );
    }
  });

  const irSkip = () =>
    !ingredientRequestsReady
      ? "ingredient_requests nicht lesbar — Migration 0070 vermutlich noch nicht eingespielt"
      : false;

  async function insertRequestRow(actor, over = {}) {
    const insert = await rest("POST", "ingredient_requests", {
      token: actor.token,
      body: { requested_by: actor.userId, name: `${IR_PREFIX} ${Date.now()}`, ...over },
    });
    if (insert.ok && insert.data?.[0]?.id) {
      const id = insert.data[0].id;
      // Kein DELETE-Grant für authenticated: Aufräumen über die Service-Rolle.
      cleanupTasks.push(async () => {
        if (ENV.SUPABASE_SERVICE_ROLE_KEY) {
          await rest("DELETE", `ingredient_requests?id=eq.${id}`, {
            token: ENV.SUPABASE_SERVICE_ROLE_KEY,
          });
        }
      });
    }
    return insert;
  }

  test("ingredient_requests: Athlet legt eigenen Wunsch an und liest ihn, anon liest/schreibt nichts (kein GRANT)", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const insert = await insertRequestRow(athlete, { note: "Testhinweis" });
    assert.equal(insert.ok, true, JSON.stringify(insert.data));
    const id = insert.data[0].id;

    const own = await rest("GET", `ingredient_requests?id=eq.${id}&select=name,note`, {
      token: athlete.token,
    });
    assert.equal(own.data?.length, 1);
    assert.equal(own.data[0].note, "Testhinweis");

    const anonRead = await rest("GET", `ingredient_requests?id=eq.${id}`, { token: null });
    assert.equal(anonRead.ok, false, "anon darf ingredient_requests nicht lesen");
    const anonInsert = await rest("POST", "ingredient_requests", {
      token: null,
      body: { requested_by: athlete.userId, name: `${IR_PREFIX} anon` },
    });
    assert.equal(anonInsert.ok, false, "anon darf ingredient_requests nicht einfügen");
  });

  test("ingredient_requests: Wunsch für fremde requested_by scheitert (WITH CHECK)", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const insert = await insertRequestRow(athlete, { requested_by: trainer.userId });
    assert.equal(
      insert.ok,
      false,
      "Insert im Namen eines anderen hätte an der WITH-CHECK-Policy scheitern müssen"
    );
  });

  test("ingredient_requests: Nicht-Admin sieht nur eigene Wünsche, Admin sieht alle", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const mine = await insertRequestRow(trainer, { name: `${IR_PREFIX} trainer` });
    assert.equal(mine.ok, true, JSON.stringify(mine.data));
    const theirs = await insertRequestRow(athlete, { name: `${IR_PREFIX} athlet` });
    assert.equal(theirs.ok, true, JSON.stringify(theirs.data));
    const trainerRowId = mine.data[0].id;
    const athleteRowId = theirs.data[0].id;

    if (!testTrainerIsAdmin) {
      const trainerSeesOther = await rest("GET", `ingredient_requests?id=eq.${athleteRowId}`, {
        token: trainer.token,
      });
      assert.equal(trainerSeesOther.ok, true);
      assert.equal(
        trainerSeesOther.data?.length ?? 0,
        0,
        "Nicht-Admin sieht den Wunsch eines anderen"
      );
      const trainerSeesOwn = await rest("GET", `ingredient_requests?id=eq.${trainerRowId}`, {
        token: trainer.token,
      });
      assert.equal(trainerSeesOwn.data?.length, 1);
    }
    if (testAthleteIsAdmin) {
      const adminSeesOther = await rest("GET", `ingredient_requests?id=eq.${trainerRowId}`, {
        token: athlete.token,
      });
      assert.equal(adminSeesOther.data?.length, 1, "Admin muss alle Wünsche lesen");
    }
    if (testTrainerIsAdmin && !testAthleteIsAdmin) {
      return t.skip(
        "Weder Trainer- noch Athlet-Account ist Nicht-Admin bzw. Admin in passender Rolle"
      );
    }
  });

  test("ingredient_requests: kein UPDATE/DELETE für authenticated (kein GRANT)", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    const insert = await insertRequestRow(athlete);
    assert.equal(insert.ok, true, JSON.stringify(insert.data));
    const id = insert.data[0].id;
    const patch = await rest("PATCH", `ingredient_requests?id=eq.${id}`, {
      token: athlete.token,
      body: { name: "geändert" },
    });
    assert.equal(patch.ok, false, "PATCH hätte ohne UPDATE-GRANT scheitern müssen");
    const del = await rest("DELETE", `ingredient_requests?id=eq.${id}`, { token: athlete.token });
    assert.equal(del.ok, false, "DELETE hätte ohne DELETE-GRANT scheitern müssen");
    const still = await rest("GET", `ingredient_requests?id=eq.${id}&select=name`, {
      token: athlete.token,
    });
    assert.equal(still.data?.[0]?.name?.startsWith(IR_PREFIX), true);
  });

  test("ingredient_requests: leerer/zu langer Name und zu lange Notiz scheitern am Check-Constraint", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY)
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    for (const over of [
      { name: "" },
      { name: "   " },
      { name: "x".repeat(101) },
      { name: `${IR_PREFIX} n`, note: "y".repeat(301) },
    ]) {
      const bad = await insertRequestRow(athlete, over);
      assert.equal(
        bad.ok,
        false,
        `Constraint hätte ${JSON.stringify(over).slice(0, 40)} ablehnen müssen`
      );
    }
    const edge = await insertRequestRow(athlete, { name: "x".repeat(100), note: "y".repeat(300) });
    assert.equal(edge.ok, true, JSON.stringify(edge.data));
  });

  test("ingredient_requests: höchstens 20 je Athlet — der 21. scheitert am Trigger", async (t) => {
    if (irSkip()) return t.skip(irSkip());
    const service = ENV.SUPABASE_SERVICE_ROLE_KEY;
    if (!service) return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt — kein Aufräumpfad");
    // Trainer-Account: hat sonst keine Wünsche; alle Testzeilen tragen den Präfix.
    cleanupTasks.push(async () => {
      await rest(
        "DELETE",
        `ingredient_requests?requested_by=eq.${trainer.userId}&name=like.${encodeURIComponent(IR_PREFIX)}*`,
        {
          token: service,
        }
      );
    });
    const existing = await rest(
      "GET",
      `ingredient_requests?requested_by=eq.${trainer.userId}&select=id`,
      { token: service }
    );
    const free = 20 - (existing.data?.length ?? 0);
    if (free < 0) return t.skip("Trainer-Account hat schon mehr als 20 Wünsche");
    if (free > 0) {
      const fill = await rest("POST", "ingredient_requests", {
        token: service,
        body: Array.from({ length: free }, (_, i) => ({
          requested_by: trainer.userId,
          name: `${IR_PREFIX} fill ${i}`,
        })),
        prefer: "return=minimal",
      });
      assert.equal(fill.ok, true, JSON.stringify(fill.data));
    }
    const over = await rest("POST", "ingredient_requests", {
      token: trainer.token,
      body: { requested_by: trainer.userId, name: `${IR_PREFIX} 21` },
    });
    assert.equal(over.ok, false, "der 21. Wunsch hätte am Limit-Trigger scheitern müssen");
    assert.match(over.data?.message ?? "", /limit of 20/);
  });

  // --- 19. recipe_ratings (0075, Fahrplan 30 B3) ---------------------------------
  // Sterne 1-5 nur auf freigegebene Rezepte, nicht auf das eigene, je Athlet und Rezept
  // eine Zeile. Einzelzeilen sind nur dem Bewerter lesbar; Schnitt und Anzahl kommen aus
  // der View recipe_rating_stats (ohne Athlet-ID). Setup-Rezepte legt der Service-Key an.
  // "Fremd" ist der Trainer-Account (zweite echte Identität, nicht Admin).

  let ratingsReady = false;

  test("recipe_ratings: Tabelle und View sind lesbar (0075 eingespielt?)", async () => {
    const probe = await rest("GET", "recipe_ratings?select=id&limit=1", { token: athlete.token });
    const view = await rest("GET", "recipe_rating_stats?select=recipe_id&limit=1", {
      token: athlete.token,
    });
    ratingsReady = probe.ok && view.ok;
    if (!ratingsReady) {
      console.warn("recipe_ratings/recipe_rating_stats nicht lesbar — Migration 0075 fehlt?");
    }
  });

  const ratingsSkip = () =>
    !ratingsReady
      ? "recipe_ratings nicht lesbar — Migration 0075 vermutlich noch nicht eingespielt"
      : !ENV.SUPABASE_SERVICE_ROLE_KEY
        ? "SUPABASE_SERVICE_ROLE_KEY fehlt — kein Setup-/Aufräumpfad"
        : false;

  /** Setup: ein Rezept (source=own) mit Status und Einreicher, Aufräumen per Service-Key. */
  async function ratingRecipe(over = {}) {
    const res = await insertRecipeRow(ENV.SUPABASE_SERVICE_ROLE_KEY, {
      source: "own",
      status: "approved",
      submitted_by: null,
      ...over,
    });
    assert.equal(res.ok, true, `Setup-Rezept fehlgeschlagen: ${JSON.stringify(res.data)}`);
    const id = res.data[0].id;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
    });
    return id;
  }

  const rate = (who, recipeId, stars, over = {}) =>
    rest("POST", "recipe_ratings", {
      token: who.token,
      body: { recipe_id: recipeId, athlete_id: who.userId, stars, ...over },
    });

  test("recipe_ratings: Athlet legt eigene Bewertung an, liest sie, ändert sie und nimmt sie zurück", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();

    const created = await rate(athlete, recipeId, 4);
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const id = created.data[0].id;

    const own = await rest("GET", `recipe_ratings?recipe_id=eq.${recipeId}&select=stars`, {
      token: athlete.token,
    });
    assert.deepEqual(own.data, [{ stars: 4 }]);

    const changed = await rest("PATCH", `recipe_ratings?id=eq.${id}`, {
      token: athlete.token,
      body: { stars: 2 },
    });
    assert.equal(changed.data?.[0]?.stars, 2, "Athlet konnte die eigene Bewertung nicht ändern");

    const removed = await rest("DELETE", `recipe_ratings?id=eq.${id}`, { token: athlete.token });
    assert.equal(removed.data?.length, 1, "Athlet konnte die eigene Bewertung nicht zurücknehmen");
    const gone = await rest("GET", `recipe_ratings?id=eq.${id}`, { token: athlete.token });
    assert.deepEqual(gone.data, []);
  });

  test("recipe_ratings: fremde Zeile ist weder lesbar noch änderbar noch löschbar", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    const created = await rate(athlete, recipeId, 5);
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const id = created.data[0].id;

    // PATCH/DELETE ohne RLS-Treffer liefern HTTP 200 mit [] — Zeilenzahl prüfen, nicht .ok
    const read = await rest("GET", `recipe_ratings?id=eq.${id}`, { token: trainer.token });
    assert.deepEqual(read.data, [], "fremde Einzelbewertung darf nicht lesbar sein");
    const patch = await rest("PATCH", `recipe_ratings?id=eq.${id}`, {
      token: trainer.token,
      body: { stars: 1 },
    });
    assert.deepEqual(patch.data, [], "fremde Zeile darf nicht änderbar sein");
    const del = await rest("DELETE", `recipe_ratings?id=eq.${id}`, { token: trainer.token });
    assert.deepEqual(del.data, [], "fremde Zeile darf nicht löschbar sein");

    const still = await rest("GET", `recipe_ratings?id=eq.${id}&select=stars`, {
      token: athlete.token,
    });
    assert.deepEqual(still.data, [{ stars: 5 }]);
  });

  test("recipe_ratings: Bewertung unter fremder athlete_id scheitert an WITH CHECK", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    const res = await rate(athlete, recipeId, 3, { athlete_id: trainer.userId });
    assert.equal(res.ok, false, "Bewertung im Namen eines anderen hätte scheitern müssen");
  });

  test("recipe_ratings: das eigene Rezept lässt sich nicht bewerten", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    // Athleten-Rezepte starten als pending; die Freigabe setzt der Dienst (wie der Admin)
    const recipeId = await ratingRecipe({
      source: "athlete",
      status: "pending",
      submitted_by: athlete.userId,
    });
    const approve = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "approved" },
    });
    assert.equal(approve.ok, true, JSON.stringify(approve.data));
    const res = await rate(athlete, recipeId, 5);
    assert.equal(res.ok, false, "Bewertung des eigenen Rezepts hätte scheitern müssen");
    assert.match(res.data?.message ?? "", /own recipe/);
    const other = await rate(trainer, recipeId, 5);
    assert.equal(other.ok, true, "ein anderer darf dieses Rezept bewerten");
  });

  test("recipe_ratings: nur freigegebene Rezepte (pending und rejected werden abgelehnt)", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const pending = await ratingRecipe({
      source: "athlete",
      status: "pending",
      submitted_by: trainer.userId,
    });
    const rejected = await ratingRecipe({ status: "rejected", rejection_reason: "RLS-Test" });
    for (const id of [pending, rejected]) {
      const res = await rate(athlete, id, 4);
      assert.equal(res.ok, false, "Sterne auf nicht freigegebenes Rezept hätten scheitern müssen");
    }
  });

  test("recipe_ratings: Rezept einer Bewertung lässt sich nicht auf ein nicht freigegebenes umbiegen", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const approved = await ratingRecipe();
    const pending = await ratingRecipe({
      source: "athlete",
      status: "pending",
      submitted_by: trainer.userId,
    });
    const created = await rate(athlete, approved, 4);
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const move = await rest("PATCH", `recipe_ratings?id=eq.${created.data[0].id}`, {
      token: athlete.token,
      body: { recipe_id: pending },
    });
    assert.equal(move.ok, false, "UPDATE von recipe_id auf pending hätte scheitern müssen");
  });

  test("recipe_ratings: Sterne 0 und 6 werden abgelehnt, 1 und 5 sind erlaubt", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    for (const bad of [0, 6]) {
      const res = await rate(athlete, recipeId, bad);
      assert.equal(res.ok, false, `stars=${bad} hätte am CHECK scheitern müssen`);
    }
    const low = await rate(athlete, recipeId, 1);
    assert.equal(low.ok, true, JSON.stringify(low.data));
    const high = await rest("PATCH", `recipe_ratings?id=eq.${low.data[0].id}`, {
      token: athlete.token,
      body: { stars: 5 },
    });
    assert.equal(high.data?.[0]?.stars, 5);
  });

  test("recipe_ratings: zweite Bewertung desselben Athleten für dasselbe Rezept scheitert (unique)", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    assert.equal((await rate(athlete, recipeId, 3)).ok, true);
    const dup = await rate(athlete, recipeId, 4);
    assert.equal(dup.ok, false, "zweiter Insert hätte am unique-Constraint scheitern müssen");
  });

  test("recipe_ratings: anon kommt weder an die Tabelle noch an die View", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    assert.equal((await rate(athlete, recipeId, 4)).ok, true);
    const table = await rest("GET", "recipe_ratings?select=id", { token: null });
    assert.equal(table.ok, false, "anon darf recipe_ratings nicht lesen (kein GRANT)");
    const view = await rest("GET", "recipe_rating_stats?select=recipe_id", { token: null });
    assert.equal(view.ok, false, "anon darf recipe_rating_stats nicht lesen (kein GRANT)");
    const insert = await rest("POST", "recipe_ratings", {
      token: null,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, stars: 1 },
    });
    assert.equal(insert.ok, false, "anon darf nicht bewerten");
  });

  test("recipe_rating_stats: Schnitt und Anzahl für alle, aber ohne Athlet-ID und nur freigegeben", async (t) => {
    if (ratingsSkip()) return t.skip(ratingsSkip());
    const recipeId = await ratingRecipe();
    const unrated = await ratingRecipe();
    assert.equal((await rate(athlete, recipeId, 5)).ok, true);
    assert.equal((await rate(trainer, recipeId, 4)).ok, true);

    // Jeder Angemeldete sieht Schnitt und Anzahl — auch wer selbst nicht bewertet hat
    const stats = await rest("GET", `recipe_rating_stats?recipe_id=eq.${recipeId}`, {
      token: athlete.token,
    });
    assert.equal(stats.ok, true);
    assert.equal(stats.data.length, 1);
    assert.deepEqual(Object.keys(stats.data[0]).sort(), ["avg_stars", "rating_count", "recipe_id"]);
    assert.equal(stats.data[0].rating_count, 2);
    assert.equal(Number(stats.data[0].avg_stars), 4.5);
    assert.equal(JSON.stringify(stats.data).includes(athlete.userId), false);
    assert.equal(JSON.stringify(stats.data).includes(trainer.userId), false);

    // Rezept ohne Bewertung: keine Zeile (die App zeigt "noch nicht bewertet", keine Null)
    const none = await rest("GET", `recipe_rating_stats?recipe_id=eq.${unrated}`, {
      token: athlete.token,
    });
    assert.deepEqual(none.data, []);

    // Der Trainer sieht an der Basistabelle nur die eigene Zeile, nicht die des Athleten
    const rows = await rest(
      "GET",
      `recipe_ratings?recipe_id=eq.${recipeId}&select=athlete_id,stars`,
      {
        token: trainer.token,
      }
    );
    assert.deepEqual(rows.data, [{ athlete_id: trainer.userId, stars: 4 }]);

    // Verliert das Rezept die Freigabe, verschwindet es aus der View
    const revoke = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "rejected", rejection_reason: "RLS-Test" },
    });
    assert.equal(revoke.ok, true, JSON.stringify(revoke.data));
    const hidden = await rest("GET", `recipe_rating_stats?recipe_id=eq.${recipeId}`, {
      token: athlete.token,
    });
    assert.deepEqual(hidden.data, []);
  });

  // --- 20. recipe_votes für Rezepte in Prüfung (0076, Fahrplan 30 B4) ------------
  // Daumen nur auf pending, nicht auf das eigene Rezept. Lesen: eigene Zeile, der Admin
  // alle; Zahlen für alle über die View recipe_vote_stats (ohne Athlet-ID).
  // "Fremd" ist der Trainer-Account; er ist die Nicht-Admin-Identität (s. nonAdminActorSkip).

  let votesReviewReady = false;

  test("recipe_votes: View recipe_vote_stats ist lesbar (0076 eingespielt?)", async () => {
    const view = await rest("GET", "recipe_vote_stats?select=recipe_id&limit=1", {
      token: athlete.token,
    });
    votesReviewReady = view.ok;
    if (!votesReviewReady) console.warn("recipe_vote_stats nicht lesbar — Migration 0076 fehlt?");
  });

  const votesReviewSkip = () =>
    !votesReviewReady
      ? "recipe_vote_stats nicht lesbar — Migration 0076 vermutlich noch nicht eingespielt"
      : !ENV.SUPABASE_SERVICE_ROLE_KEY
        ? "SUPABASE_SERVICE_ROLE_KEY fehlt — kein Setup-/Aufräumpfad"
        : false;

  /** Setup: ein Rezept (source=own) mit Status und Einreicher, Aufräumen per Service-Key. */
  async function reviewRecipe(over = {}) {
    const res = await insertRecipeRow(ENV.SUPABASE_SERVICE_ROLE_KEY, {
      source: "own",
      status: "pending",
      submitted_by: null,
      ...over,
    });
    assert.equal(res.ok, true, `Setup-Rezept fehlgeschlagen: ${JSON.stringify(res.data)}`);
    const id = res.data[0].id;
    cleanupTasks.push(async () => {
      await rest("DELETE", `recipes?id=eq.${id}`, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });
    });
    return id;
  }

  const thumb = (who, recipeId, vote, over = {}) =>
    rest("POST", "recipe_votes", {
      token: who.token,
      body: { recipe_id: recipeId, athlete_id: who.userId, vote, ...over },
    });

  test("recipe_votes: Daumen auf ein Rezept in Prüfung — anlegen, ändern, kein Löschen", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const recipeId = await reviewRecipe();
    const created = await thumb(athlete, recipeId, "up");
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const id = created.data[0].id;

    const changed = await rest("PATCH", `recipe_votes?id=eq.${id}`, {
      token: athlete.token,
      body: { vote: "down" },
    });
    assert.equal(changed.data?.[0]?.vote, "down");

    const removed = await rest("DELETE", `recipe_votes?id=eq.${id}`, { token: athlete.token });
    assert.equal(removed.ok, false, "Athleten dürfen Daumen nicht löschen (kein DELETE-Recht)");
    const still = await rest("GET", `recipe_votes?id=eq.${id}&select=vote`, {
      token: athlete.token,
    });
    assert.deepEqual(still.data, [{ vote: "down" }]);
  });

  test("recipe_votes: freigegebene und abgelehnte Rezepte nehmen keine Daumen an", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const approved = await reviewRecipe({ status: "approved" });
    const rejected = await reviewRecipe({ status: "rejected", rejection_reason: "RLS-Test" });
    for (const id of [approved, rejected]) {
      const res = await thumb(athlete, id, "up");
      assert.equal(res.ok, false, "Daumen auf nicht offenes Rezept hätte scheitern müssen");
      assert.match(res.data?.message ?? "", /in review/);
    }
  });

  test("recipe_votes: Rezept eines Daumens lässt sich nicht auf ein nicht offenes umbiegen", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const pending = await reviewRecipe();
    const approved = await reviewRecipe({ status: "approved" });
    const created = await thumb(athlete, pending, "up");
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const move = await rest("PATCH", `recipe_votes?id=eq.${created.data[0].id}`, {
      token: athlete.token,
      body: { recipe_id: approved },
    });
    assert.equal(move.ok, false, "UPDATE von recipe_id auf approved hätte scheitern müssen");
  });

  test("recipe_votes: nach der Entscheidung lässt sich der Daumen auch per direktem PATCH nicht mehr ändern", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const recipeId = await reviewRecipe();
    const created = await thumb(athlete, recipeId, "up");
    assert.equal(created.ok, true, JSON.stringify(created.data));
    const decide = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "approved" },
    });
    assert.equal(decide.ok, true, JSON.stringify(decide.data));
    const change = await rest("PATCH", `recipe_votes?id=eq.${created.data[0].id}`, {
      token: athlete.token,
      body: { vote: "down" },
    });
    assert.equal(
      change.ok,
      false,
      "Änderung des Daumens auf ein entschiedenes Rezept hätte scheitern müssen"
    );
    assert.match(change.data?.message ?? "", /in review/);
  });

  test("recipe_votes: auf das eigene Rezept in Prüfung gibt es keinen Daumen, andere dürfen", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const recipeId = await reviewRecipe({ source: "athlete", submitted_by: athlete.userId });
    const own = await thumb(athlete, recipeId, "up");
    assert.equal(own.ok, false, "Daumen auf das eigene Rezept hätte scheitern müssen");
    assert.match(own.data?.message ?? "", /own recipe/);
    const other = await thumb(trainer, recipeId, "up");
    assert.equal(other.ok, true, JSON.stringify(other.data));
  });

  test("recipe_votes: Daumen im Namen eines anderen und anon scheitern", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    const recipeId = await reviewRecipe();
    const foreign = await thumb(athlete, recipeId, "up", { athlete_id: trainer.userId });
    assert.equal(foreign.ok, false, "Daumen im Namen eines anderen hätte scheitern müssen");
    const anon = await rest("POST", "recipe_votes", {
      token: null,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, vote: "up" },
    });
    assert.equal(anon.ok, false, "anon darf keinen Daumen geben");
    const anonRead = await rest("GET", "recipe_vote_stats?select=recipe_id", { token: null });
    assert.equal(anonRead.ok, false, "anon darf recipe_vote_stats nicht lesen (kein GRANT)");
  });

  test("recipe_vote_stats: Zahlen für alle ohne Athlet-ID, fremde Zeilen bleiben verborgen", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    if (testTrainerIsAdmin) return t.skip("Trainer-Test-Account hat is_admin=true");
    const recipeId = await reviewRecipe();
    const empty = await reviewRecipe();
    assert.equal((await thumb(athlete, recipeId, "up")).ok, true);
    assert.equal((await thumb(trainer, recipeId, "down")).ok, true);

    // Der Trainer sieht beide Zahlen, aber keine Athlet-ID
    const stats = await rest("GET", `recipe_vote_stats?recipe_id=eq.${recipeId}`, {
      token: trainer.token,
    });
    assert.equal(stats.ok, true);
    assert.deepEqual(Object.keys(stats.data[0]).sort(), ["down_count", "recipe_id", "up_count"]);
    assert.equal(stats.data[0].up_count, 1);
    assert.equal(stats.data[0].down_count, 1);
    assert.equal(JSON.stringify(stats.data).includes(athlete.userId), false);
    assert.equal(JSON.stringify(stats.data).includes(trainer.userId), false);

    // Rezept ohne Daumen: keine Zeile (die App zeigt 0 und 0)
    const none = await rest("GET", `recipe_vote_stats?recipe_id=eq.${empty}`, {
      token: trainer.token,
    });
    assert.deepEqual(none.data, []);

    // An der Basistabelle sieht der Trainer nur die eigene Zeile
    const rows = await rest("GET", `recipe_votes?recipe_id=eq.${recipeId}&select=athlete_id,vote`, {
      token: trainer.token,
    });
    assert.deepEqual(rows.data, [{ athlete_id: trainer.userId, vote: "down" }]);

    // Verlässt das Rezept die Prüfung, verschwindet es aus der View
    const decide = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "approved" },
    });
    assert.equal(decide.ok, true, JSON.stringify(decide.data));
    const hidden = await rest("GET", `recipe_vote_stats?recipe_id=eq.${recipeId}`, {
      token: trainer.token,
    });
    assert.deepEqual(hidden.data, []);
  });

  test("recipe_votes: der Admin sieht alle Daumen mit Athlet-ID", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    if (!testAthleteIsAdmin) return t.skip("Test-Athlet ist kein Admin — Admin-Pfad nicht prüfbar");
    if (testTrainerIsAdmin) return t.skip("Trainer-Test-Account hat is_admin=true");
    const recipeId = await reviewRecipe();
    assert.equal((await thumb(trainer, recipeId, "up")).ok, true);
    const seen = await rest("GET", `recipe_votes?recipe_id=eq.${recipeId}&select=athlete_id,vote`, {
      token: athlete.token,
    });
    assert.deepEqual(seen.data, [{ athlete_id: trainer.userId, vote: "up" }]);
  });

  test("recipe_votes: die Trigger-Funktion ist für Athleten nicht aufrufbar", async (t) => {
    if (votesReviewSkip()) return t.skip(votesReviewSkip());
    for (const token of [athlete.token, null]) {
      const call = await rest("POST", "rpc/recipe_votes_check_rules", { token, body: {} });
      assert.equal(call.ok, false, "recipe_votes_check_rules darf nicht per RPC aufrufbar sein");
    }
  });

  // --- 21. recipe_comments + recipe_comment_votes (0077, Fahrplan 30 B5) ---------
  // Kommentare auf Rezepte in Prüfung und freigegebene: 1-500 Zeichen, nicht nur Leerraum,
  // nur mit gesetztem Pseudonym. Basistabellen nur eigene Zeile (Admin alle); die Anzeige
  // liest die View recipe_comment_feed ohne Athlet-ID. Daumen auf Kommentare: nicht auf den
  // eigenen, nicht zurücknehmbar. "Fremd" ist der Trainer-Account (Nicht-Admin).

  let commentsReady = false;
  let commentNamesOk = false; // beide Test-Accounts haben ein eigenes Pseudonym (nicht den E-Mail-Teil)

  const emailLocal = (email) =>
    String(email ?? "")
      .split("@")[0]
      .toLowerCase();
  async function displayNameOf(who) {
    const r = await rest("GET", `profiles?id=eq.${who.userId}&select=display_name`, {
      token: who.token,
    });
    return r.data?.[0]?.display_name ?? "";
  }

  test("recipe_comments: View recipe_comment_feed ist lesbar (0077 eingespielt?)", async () => {
    const view = await rest("GET", "recipe_comment_feed?select=id&limit=1", {
      token: athlete.token,
    });
    commentsReady = view.ok;
    if (!commentsReady) {
      console.warn("recipe_comment_feed nicht lesbar — Migration 0077 fehlt?");
      return;
    }
    const names = [
      [await displayNameOf(athlete), SUPABASE_ATHLETE1_EMAIL],
      [await displayNameOf(trainer), SUPABASE_TRAINER_EMAIL],
    ];
    commentNamesOk = names.every(
      ([name, email]) => name.trim() !== "" && name.trim().toLowerCase() !== emailLocal(email)
    );
  });

  const commentsSkip = () =>
    !commentsReady
      ? "recipe_comment_feed nicht lesbar — Migration 0077 vermutlich noch nicht eingespielt"
      : !ENV.SUPABASE_SERVICE_ROLE_KEY
        ? "SUPABASE_SERVICE_ROLE_KEY fehlt — kein Setup-/Aufräumpfad"
        : testTrainerIsAdmin
          ? "Trainer-Test-Account hat is_admin=true — Fremden-Tests brauchen einen Nicht-Admin"
          : !commentNamesOk
            ? "Ein Test-Account hat kein eigenes Pseudonym (Anzeigename leer oder gleich dem E-Mail-Teil)"
            : false;

  /** Setup-Rezept (Service-Key); Aufräumen löscht per cascade Kommentare und Daumen mit. */
  const commentRecipe = (over = {}) => reviewRecipe({ status: "approved", ...over });
  const say = (who, recipeId, body, over = {}) =>
    rest("POST", "recipe_comments", {
      token: who.token,
      body: { recipe_id: recipeId, athlete_id: who.userId, body, ...over },
    });
  const feed = (who, recipeId) =>
    rest("GET", `recipe_comment_feed?recipe_id=eq.${recipeId}&order=created_at.asc`, {
      token: who.token,
    });
  const react = (who, commentId, vote, over = {}) =>
    rest("POST", "recipe_comment_votes", {
      token: who.token,
      body: { comment_id: commentId, athlete_id: who.userId, vote, ...over },
    });
  const asService = (path) => rest("GET", path, { token: ENV.SUPABASE_SERVICE_ROLE_KEY });

  test("recipe_comments: mehrere Kommentare je Athlet auf Rezepte in Prüfung und freigegebene, Anzeige mit Pseudonym", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    for (const status of ["pending", "approved"]) {
      const recipeId = await commentRecipe({ status });
      const first = await say(athlete, recipeId, "Erster Kommentar");
      const second = await say(athlete, recipeId, "Zweiter Kommentar");
      assert.equal(first.ok, true, JSON.stringify(first.data));
      assert.equal(second.ok, true, JSON.stringify(second.data));

      const own = await feed(athlete, recipeId);
      assert.deepEqual(
        own.data.map((r) => r.body),
        ["Erster Kommentar", "Zweiter Kommentar"]
      );
      assert.equal(own.data[0].is_mine, true);
      assert.equal(own.data[0].author_name, await displayNameOf(athlete));

      // Der Fremde sieht dieselben Kommentare mit dem Pseudonym, aber nicht als seine
      const other = await feed(trainer, recipeId);
      assert.equal(other.data.length, 2);
      assert.equal(other.data[0].is_mine, false);
      assert.equal(other.data[0].author_name, await displayNameOf(athlete));
    }
  });

  test("recipe_comment_feed: nie eine Athlet-ID, nur die vereinbarten Spalten", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    assert.equal((await say(athlete, recipeId, "Text")).ok, true);
    const seen = await feed(trainer, recipeId);
    assert.deepEqual(Object.keys(seen.data[0]).sort(), [
      "author_name",
      "body",
      "created_at",
      "down_count",
      "id",
      "is_mine",
      "my_vote",
      "recipe_id",
      "up_count",
    ]);
    assert.equal(JSON.stringify(seen.data).includes(athlete.userId), false);
    assert.equal(JSON.stringify(seen.data).includes(trainer.userId), false);
  });

  test("recipe_comments: Text 1-500 Zeichen, Leerraum und zu lang scheitern, HTML bleibt wörtlich", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    for (const bad of ["", "   ", "\n\t \n"]) {
      const res = await say(athlete, recipeId, bad);
      assert.equal(res.ok, false, `Leerer Text ${JSON.stringify(bad)} hätte scheitern müssen`);
    }
    const tooLong = await say(athlete, recipeId, "a".repeat(501));
    assert.equal(tooLong.ok, false, "501 Zeichen hätten scheitern müssen");
    assert.equal(
      (await say(athlete, recipeId, "a".repeat(500))).ok,
      true,
      "500 Zeichen sind erlaubt"
    );

    const html = '<img src=x onerror="alert(1)"><b>fett</b>';
    assert.equal((await say(athlete, recipeId, html)).ok, true);
    const back = await feed(athlete, recipeId);
    assert.ok(
      back.data.some((r) => r.body === html),
      "HTML wird unverändert als Text gespeichert"
    );
  });

  test("recipe_comments: abgelehnte und unbekannte Rezepte nehmen keine Kommentare, der Autor darf unter dem eigenen schreiben", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const rejected = await commentRecipe({ status: "rejected", rejection_reason: "Test" });
    const denied = await say(athlete, rejected, "Hallo");
    assert.equal(denied.ok, false);
    assert.match(denied.data?.message ?? "", /in review or approved/);

    const ghost = await say(athlete, "00000000-0000-4000-8000-000000000000", "Hallo");
    assert.equal(ghost.ok, false, "Kommentar auf ein unbekanntes Rezept hätte scheitern müssen");

    const own = await commentRecipe({
      source: "athlete",
      status: "pending",
      submitted_by: athlete.userId,
    });
    assert.equal((await say(athlete, own, "Antwort auf Kritik")).ok, true);
  });

  test("recipe_comments: wird ein Rezept abgelehnt, verschwinden seine Kommentare aus der Anzeige", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe({ status: "pending" });
    assert.equal((await say(athlete, recipeId, "Noch sichtbar")).ok, true);
    assert.equal((await feed(trainer, recipeId)).data.length, 1);
    const reject = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "rejected", rejection_reason: "Test" },
    });
    assert.equal(reject.ok, true, JSON.stringify(reject.data));
    assert.deepEqual((await feed(trainer, recipeId)).data, []);
    // Die Zeile bleibt in der Basistabelle (Nachvollziehbarkeit)
    assert.equal((await asService(`recipe_comments?recipe_id=eq.${recipeId}`)).data.length, 1);
  });

  test("recipe_comments: nur die eigene Zeile an der Basistabelle (Fremder sieht nichts, Admin alles)", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    assert.equal((await say(trainer, recipeId, "Vom Trainer")).ok, true);
    const stranger = await rest(
      "GET",
      `recipe_comments?recipe_id=eq.${recipeId}&select=athlete_id,body`,
      {
        token: athlete.token,
      }
    );
    if (testAthleteIsAdmin) {
      assert.deepEqual(stranger.data, [{ athlete_id: trainer.userId, body: "Vom Trainer" }]);
    } else {
      assert.deepEqual(stranger.data, [], "Ein Nicht-Admin sieht fremde Basiszeilen nicht");
    }
    const mine = await rest("GET", `recipe_comments?recipe_id=eq.${recipeId}&select=body`, {
      token: trainer.token,
    });
    assert.deepEqual(mine.data, [{ body: "Vom Trainer" }]);
  });

  test("recipe_comments: Kommentar im Namen eines anderen und anon scheitern", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const foreign = await say(athlete, recipeId, "Fremd", { athlete_id: trainer.userId });
    assert.equal(foreign.ok, false, "Kommentar im Namen eines anderen hätte scheitern müssen");
    const anon = await rest("POST", "recipe_comments", {
      token: null,
      body: { recipe_id: recipeId, athlete_id: athlete.userId, body: "Anon" },
    });
    assert.equal(anon.ok, false, "anon darf nicht kommentieren (kein GRANT)");
    for (const path of [
      "recipe_comments?select=id",
      "recipe_comment_feed?select=id",
      "recipe_comment_votes?select=id",
    ]) {
      const read = await rest("GET", path, { token: null });
      assert.equal(read.ok, false, `anon darf ${path} nicht lesen (kein GRANT)`);
    }
  });

  test("recipe_comments: kein Ändern, nur der Schreiber löscht den eigenen", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const created = await say(athlete, recipeId, "Original");
    const id = created.data[0].id;

    const edit = await rest("PATCH", `recipe_comments?id=eq.${id}`, {
      token: athlete.token,
      body: { body: "Neu" },
    });
    assert.equal(edit.data?.length > 0, false, "Ändern darf nichts treffen (kein UPDATE-Grant)");
    assert.equal(
      (await asService(`recipe_comments?id=eq.${id}&select=body`)).data[0].body,
      "Original"
    );

    const foreignDelete = await rest("DELETE", `recipe_comments?id=eq.${id}`, {
      token: trainer.token,
    });
    assert.equal(foreignDelete.data?.length ?? 0, 0, "Fremdes Löschen darf nichts treffen");
    assert.equal((await asService(`recipe_comments?id=eq.${id}`)).data.length, 1);

    const ownDelete = await rest("DELETE", `recipe_comments?id=eq.${id}`, { token: athlete.token });
    assert.equal(
      ownDelete.data?.length,
      1,
      "Der Schreiber konnte den eigenen Kommentar nicht löschen"
    );
    assert.equal((await asService(`recipe_comments?id=eq.${id}`)).data.length, 0);
  });

  test("recipe_comments: ohne eigenes Pseudonym (leer oder E-Mail-Teil) wird nicht kommentiert", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const original = await displayNameOf(athlete);
    const setName = (name) =>
      rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { display_name: name },
        prefer: "return=minimal", // Athleten dürfen nur einzelne profiles-Spalten lesen (0022)
      });
    cleanupTasks.push(async () => {
      await setName(original);
    });
    try {
      for (const name of [
        emailLocal(SUPABASE_ATHLETE1_EMAIL),
        emailLocal(SUPABASE_ATHLETE1_EMAIL).toUpperCase(),
        "   ",
      ]) {
        const set = await setName(name);
        assert.equal(
          set.ok,
          true,
          `Setup: Anzeigename ${JSON.stringify(name)} nicht setzbar: ${JSON.stringify(set.data)}`
        );
        const res = await say(athlete, recipeId, "Mit E-Mail-Namen");
        assert.equal(
          res.ok,
          false,
          `Kommentar mit Namen ${JSON.stringify(name)} hätte scheitern müssen`
        );
        assert.match(res.data?.message ?? "", /display name/);
      }
    } finally {
      await setName(original);
    }
    assert.equal((await say(athlete, recipeId, "Mit Pseudonym")).ok, true);
  });

  test("recipe_comment_votes: Daumen auf fremde Kommentare — anlegen, ändern, kein Löschen, Zahlen und eigener Daumen in der Anzeige", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const commentId = (await say(athlete, recipeId, "Bewerte mich")).data[0].id;

    const up = await react(trainer, commentId, "up");
    assert.equal(up.ok, true, JSON.stringify(up.data));
    const voteId = up.data[0].id;

    let seen = await feed(trainer, recipeId);
    assert.equal(seen.data[0].up_count, 1);
    assert.equal(seen.data[0].down_count, 0);
    assert.equal(seen.data[0].my_vote, "up");
    // Der Schreiber sieht die Zahl, aber nicht den Daumen des Trainers als seinen
    seen = await feed(athlete, recipeId);
    assert.equal(seen.data[0].up_count, 1);
    assert.equal(seen.data[0].my_vote, null);
    assert.equal(JSON.stringify(seen.data).includes(trainer.userId), false);

    const changed = await rest("PATCH", `recipe_comment_votes?id=eq.${voteId}`, {
      token: trainer.token,
      body: { vote: "down" },
    });
    assert.equal(changed.data?.[0]?.vote, "down");
    seen = await feed(trainer, recipeId);
    assert.equal(seen.data[0].up_count, 0);
    assert.equal(seen.data[0].down_count, 1);

    const removed = await rest("DELETE", `recipe_comment_votes?id=eq.${voteId}`, {
      token: trainer.token,
    });
    assert.equal(
      removed.ok && removed.data?.length > 0,
      false,
      "Ein Daumen lässt sich nicht zurücknehmen"
    );
    assert.equal((await asService(`recipe_comment_votes?id=eq.${voteId}`)).data.length, 1);
  });

  test("recipe_comment_votes: nicht auf den eigenen Kommentar, nicht im Namen anderer, nur up oder down, einmal je Paar", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const commentId = (await say(athlete, recipeId, "Mein Kommentar")).data[0].id;

    const own = await react(athlete, commentId, "up");
    assert.equal(own.ok, false, "Daumen auf den eigenen Kommentar hätte scheitern müssen");
    assert.match(own.data?.message ?? "", /own comment/);

    const foreign = await react(athlete, commentId, "up", { athlete_id: trainer.userId });
    assert.equal(foreign.ok, false, "Daumen im Namen eines anderen hätte scheitern müssen");
    const anon = await rest("POST", "recipe_comment_votes", {
      token: null,
      body: { comment_id: commentId, athlete_id: trainer.userId, vote: "up" },
    });
    assert.equal(anon.ok, false, "anon darf keinen Daumen geben");

    const bad = await react(trainer, commentId, "sideways");
    assert.equal(bad.ok, false, "Unbekannter Wert hätte am CHECK scheitern müssen");

    assert.equal((await react(trainer, commentId, "up")).ok, true);
    const dup = await react(trainer, commentId, "down");
    assert.equal(
      dup.ok,
      false,
      "Zweite Zeile für dasselbe Paar hätte am unique-Constraint scheitern müssen"
    );
  });

  test("recipe_comment_votes: nach der Ablehnung des Rezepts weder neuer noch geänderter Daumen", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe({ status: "pending" });
    const commentId = (await say(athlete, recipeId, "Offen")).data[0].id;
    const voteId = (await react(trainer, commentId, "up")).data[0].id;

    const reject = await rest("PATCH", `recipes?id=eq.${recipeId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { status: "rejected", rejection_reason: "Test" },
    });
    assert.equal(reject.ok, true, JSON.stringify(reject.data));

    const change = await rest("PATCH", `recipe_comment_votes?id=eq.${voteId}`, {
      token: trainer.token,
      body: { vote: "down" },
    });
    assert.equal(
      change.ok,
      false,
      "Ein reiner Wechsel des Daumens hätte nach der Ablehnung scheitern müssen"
    );
    assert.equal(
      (await asService(`recipe_comment_votes?id=eq.${voteId}&select=vote`)).data[0].vote,
      "up"
    );
  });

  test("recipe_comment_votes: Fremde lesen keine Einzel-Daumen an der Basistabelle", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const commentId = (await say(athlete, recipeId, "Text")).data[0].id;
    assert.equal((await react(trainer, commentId, "up")).ok, true);
    const rows = await rest(
      "GET",
      `recipe_comment_votes?comment_id=eq.${commentId}&select=athlete_id,vote`,
      {
        token: athlete.token,
      }
    );
    assert.deepEqual(rows.data, [], "Der Schreiber sieht fremde Einzel-Daumen nicht");
    const mine = await rest("GET", `recipe_comment_votes?comment_id=eq.${commentId}&select=vote`, {
      token: trainer.token,
    });
    assert.deepEqual(mine.data, [{ vote: "up" }]);
  });

  test("recipe_comments: Löschen eines Kommentars entfernt seine Daumen per cascade", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const recipeId = await commentRecipe();
    const commentId = (await say(athlete, recipeId, "Text")).data[0].id;
    assert.equal((await react(trainer, commentId, "up")).ok, true);
    const del = await rest("DELETE", `recipe_comments?id=eq.${commentId}`, {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
    });
    assert.equal(del.ok, true, JSON.stringify(del.data));
    assert.deepEqual((await asService(`recipe_comment_votes?comment_id=eq.${commentId}`)).data, []);
  });

  test("recipe_comments: die Trigger-Funktionen sind für Athleten und anon nicht aufrufbar", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    for (const fn of ["recipe_comments_check_rules", "recipe_comment_votes_check_rules"]) {
      for (const token of [athlete.token, null]) {
        const call = await rest("POST", `rpc/${fn}`, { token, body: {} });
        assert.equal(call.ok, false, `${fn} darf nicht per RPC aufrufbar sein`);
      }
    }
  });

  test("admin_audit_log: eine erfundene Aktion scheitert weiterhin am CHECK, Athleten schreiben den Log nicht", async (t) => {
    if (commentsSkip()) return t.skip(commentsSkip());
    const bogus = await rest("POST", "admin_audit_log", {
      token: ENV.SUPABASE_SERVICE_ROLE_KEY,
      body: { actor_id: athlete.userId, target_user_id: athlete.userId, action: "erfunden" },
    });
    assert.equal(bogus.ok, false, "Eine unbekannte Audit-Aktion hätte scheitern müssen");
    const byAthlete = await rest("POST", "admin_audit_log", {
      token: athlete.token,
      body: {
        actor_id: athlete.userId,
        target_user_id: trainer.userId,
        action: "delete_recipe_comment",
      },
    });
    assert.equal(byAthlete.ok, false, "Athleten dürfen den Audit-Log nicht schreiben");
  });

  // --- Trainingsdaten je Profil (Migration 0078, Fahrplan 26 E1) -----------
  // training_rides / training_wellness / training_profile_data /
  // athlete_profile_extras: lesen self + Trainer + Admin, zusätzlich alle
  // Eingeloggten bei profiles.training_data_public; schreiben nur service_role.
  // Setup-Zeilen legt der Service-Key an und räumt sie wieder weg.

  const TD_TABLES = [
    "training_rides",
    "training_wellness",
    "training_profile_data",
    "athlete_profile_extras",
  ];
  const TD_STAMP = Date.now();
  let tdSeeded = false;
  let tdOriginalSwitch; // undefined = noch nicht gelesen

  const tdSkip = () => {
    if (!ENV.SUPABASE_SERVICE_ROLE_KEY) return "SUPABASE_SERVICE_ROLE_KEY fehlt in .env";
    if (!strangerUsable) return "Dritte Identität (Athlet 2) fehlt oder ist Admin/Coach";
    return false;
  };

  const svcWrite = (method, path, body, prefer) =>
    rest(method, path, { token: ENV.SUPABASE_SERVICE_ROLE_KEY, body, prefer });

  // profiles hat nur Spalten-Grants: PATCH ohne return=minimal scheitert am
  // fehlenden SELECT auf alle Spalten. Ob ein fremder PATCH gegriffen hat,
  // zeigt deshalb nur ein Lesen des Schalters.
  async function ownSwitch() {
    const r = await rest(
      "GET",
      `profiles_visible?id=eq.${athlete.userId}&select=training_data_public`,
      { token: athlete.token }
    );
    return r.data?.[0]?.training_data_public;
  }

  async function setSwitch(value) {
    const r = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
      token: athlete.token,
      body: { training_data_public: value },
      prefer: "return=minimal",
    });
    assert.equal(r.ok, true, `Schalter setzen fehlgeschlagen: ${JSON.stringify(r.data)}`);
  }

  /** Legt je Tabelle eine Zeile für Athlet 1 an; false, wenn 0078 fehlt oder echte Zeilen existieren. */
  async function seedTrainingData() {
    if (tdSeeded) return true;
    for (const table of TD_TABLES) {
      const existing = await svcWrite(
        "GET",
        `${table}?profile_id=eq.${athlete.userId}&select=profile_id&limit=1`
      );
      if (!existing.ok) return false; // Migration 0078 nicht eingespielt
      if (existing.data.length) return false; // echte Daten: nicht anfassen
    }
    tdOriginalSwitch = await ownSwitch();
    const rows = {
      training_rides: {
        profile_id: athlete.userId,
        ride_key: `rls-test-${TD_STAMP}`,
        ride_date: "2026-01-01",
        data: { dateISO: "2026-01-01", km: 10 },
      },
      training_wellness: { profile_id: athlete.userId, day: "2026-01-01", data: { hrv: 50 } },
      training_profile_data: { profile_id: athlete.userId, meta: { source: "rls-test" } },
      athlete_profile_extras: { profile_id: athlete.userId, ftp_measured: 200 },
    };
    cleanupTasks.push(async () => {
      if (tdOriginalSwitch === undefined) return;
      const r = await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { training_data_public: tdOriginalSwitch },
        prefer: "return=minimal",
      });
      if (!r.ok)
        throw new Error(`training_data_public nicht zurückgesetzt: ${JSON.stringify(r.data)}`);
    });
    for (const [table, body] of Object.entries(rows)) {
      cleanupTasks.push(async () => {
        const del = await svcWrite("DELETE", `${table}?profile_id=eq.${athlete.userId}`);
        if (!del.ok)
          throw new Error(`${table}-Testzeile nicht gelöscht: ${JSON.stringify(del.data)}`);
      });
      const ins = await svcWrite("POST", table, body);
      assert.equal(ins.ok, true, `Setup ${table} fehlgeschlagen: ${JSON.stringify(ins.data)}`);
    }
    tdSeeded = true;
    return true;
  }

  async function tdReady(t) {
    const skip = tdSkip();
    if (skip) {
      t.skip(skip);
      return false;
    }
    if (!(await seedTrainingData())) {
      t.skip(
        "Migration 0078 fehlt oder Athlet 1 hat schon echte Trainingsdaten — Setup übersprungen"
      );
      return false;
    }
    return true;
  }

  const rowCount = async (table, token) => {
    const r = await rest("GET", `${table}?profile_id=eq.${athlete.userId}&select=profile_id`, {
      token,
    });
    return r.ok ? r.data.length : -1;
  };

  test("training_*: Athlet liest die eigenen Zeilen, Fremde und anon bei ausgeschaltetem Schalter nicht", async (t) => {
    if (!(await tdReady(t))) return;
    await setSwitch(false);
    for (const table of TD_TABLES) {
      assert.ok((await rowCount(table, athlete.token)) >= 1, `${table}: eigene Zeile fehlt`);
      assert.equal(
        await rowCount(table, stranger.token),
        0,
        `${table}: Fremder sieht Zeile (Schalter aus)`
      );
      const anon = await rest("GET", `${table}?select=profile_id`, { token: null });
      assert.equal(anon.ok, false, `${table}: anon darf nicht lesen`);
    }
  });

  test("training_*: Trainer liest die Zeilen seines Athleten", async (t) => {
    if (coachSkip()) return t.skip(coachSkip());
    if (!(await tdReady(t))) return;
    await setSwitch(false);
    for (const table of TD_TABLES) {
      assert.ok((await rowCount(table, trainer.token)) >= 1, `${table}: Trainer sieht Zeile nicht`);
    }
  });

  test("training_*: Schalter an → alle Eingeloggten lesen, anon weiter nicht; Schalter aus → wieder gesperrt", async (t) => {
    if (!(await tdReady(t))) return;
    await setSwitch(true);
    for (const table of TD_TABLES) {
      assert.ok(
        (await rowCount(table, stranger.token)) >= 1,
        `${table}: Fremder sieht Zeile trotz Schalter an nicht`
      );
      const anon = await rest("GET", `${table}?select=profile_id`, { token: null });
      assert.equal(anon.ok, false, `${table}: anon darf auch bei Schalter an nicht lesen`);
    }
    await setSwitch(false);
    for (const table of TD_TABLES) {
      assert.equal(
        await rowCount(table, stranger.token),
        0,
        `${table}: Fremder sieht Zeile nach Ausschalten`
      );
    }
  });

  test("training_*: Athlet, Trainer und Fremde schreiben keine dieser Tabellen", async (t) => {
    if (!(await tdReady(t))) return;
    const bodies = {
      training_rides: {
        profile_id: athlete.userId,
        ride_key: "rls-x",
        ride_date: "2026-01-02",
        data: {},
      },
      training_wellness: { profile_id: athlete.userId, day: "2026-01-02", data: {} },
      training_profile_data: { profile_id: athlete.userId },
      athlete_profile_extras: { profile_id: athlete.userId },
    };
    const actors = [athlete, stranger, ...(coachLinkOk ? [trainer] : [])];
    for (const table of TD_TABLES) {
      for (const who of actors) {
        const ins = await rest("POST", table, { token: who.token, body: bodies[table] });
        assert.equal(ins.ok, false, `${table}: Insert durch Nicht-Service hätte scheitern müssen`);
        // PATCH/DELETE: blockiert heißt Fehler ODER leere Trefferliste (s. rest()-Kommentar).
        const patch = await rest("PATCH", `${table}?profile_id=eq.${athlete.userId}`, {
          token: who.token,
          body: { updated_at: new Date().toISOString() },
        });
        assert.ok(
          !patch.ok || patch.data.length === 0,
          `${table}: Update durch Nicht-Service ging durch`
        );
        const del = await rest("DELETE", `${table}?profile_id=eq.${athlete.userId}`, {
          token: who.token,
        });
        assert.ok(
          !del.ok || del.data.length === 0,
          `${table}: Delete durch Nicht-Service ging durch`
        );
      }
    }
    for (const table of TD_TABLES) {
      assert.ok((await rowCount(table, athlete.token)) >= 1, `${table}: Zeile ist verschwunden`);
    }
  });

  test("profiles.training_data_public: Athlet setzt ihn selbst, Fremde und Trainer nicht", async (t) => {
    if (!(await tdReady(t))) return;
    assert.equal(
      typeof (await ownSwitch()),
      "boolean",
      "profiles_visible trägt training_data_public nicht"
    );
    await setSwitch(true);
    assert.equal(await ownSwitch(), true);
    await setSwitch(false);
    assert.equal(await ownSwitch(), false);

    for (const who of [stranger, ...(coachLinkOk ? [trainer] : [])]) {
      await rest("PATCH", `profiles?id=eq.${athlete.userId}`, {
        token: who.token,
        body: { training_data_public: true },
        prefer: "return=minimal",
      });
      assert.equal(await ownSwitch(), false, "Fremder/Trainer darf den Schalter nicht setzen");
      const rpc = await rest("POST", "rpc/set_training_data_public", {
        token: who.token,
        body: { aid: athlete.userId, val: true },
      });
      assert.equal(rpc.ok, false, "RPC für fremdes Profil hätte scheitern müssen");
    }
    assert.equal(await ownSwitch(), false, "Schalter wurde trotz Sperre geändert");

    const anon = await rest("POST", "rpc/set_training_data_public", {
      token: null,
      body: { aid: athlete.userId, val: true },
    });
    assert.equal(anon.ok, false, "anon darf die RPC nicht aufrufen");
  });

  test("profiles.training_data_public: der Athlet nutzt die RPC für sich selbst", async (t) => {
    if (!(await tdReady(t))) return;
    const on = await rest("POST", "rpc/set_training_data_public", {
      token: athlete.token,
      body: { aid: athlete.userId, val: true },
    });
    assert.equal(on.ok, true, `RPC (self) fehlgeschlagen: ${JSON.stringify(on.data)}`);
    assert.equal(await ownSwitch(), true);
    await setSwitch(false);
  });

  test("training_*: Admin liest alles und legt den Schalter fremder Profile um", async (t) => {
    if (!(await tdReady(t))) return;
    const authHeaders = {
      apikey: ENV.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${ENV.SUPABASE_SERVICE_ROLE_KEY}`,
      "Content-Type": "application/json",
    };
    const email = `rls-test-td-admin-${TD_STAMP}@example.com`;
    const password = "rls-test-Passw0rd-9x!";
    const created = await fetch(`${SUPABASE_URL}/auth/v1/admin/generate_link`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({ type: "invite", email }),
    });
    const body = await created.json();
    assert.equal(created.ok, true, `generate_link fehlgeschlagen: ${JSON.stringify(body)}`);
    const adminId = body.id;
    cleanupTasks.push(async () => {
      const del = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${adminId}`, {
        method: "DELETE",
        headers: authHeaders,
      });
      if (!del.ok) throw new Error(`Test-Admin ${adminId} nicht gelöscht: ${await del.text()}`);
    });
    const pw = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${adminId}`, {
      method: "PUT",
      headers: authHeaders,
      body: JSON.stringify({ password, role: "authenticated", email_confirm: true }),
    });
    assert.equal(pw.ok, true, "Passwort für Test-Admin nicht gesetzt");
    const promote = await svcWrite(
      "PATCH",
      `profiles?id=eq.${adminId}`,
      { is_admin: true },
      "return=minimal"
    );
    assert.equal(promote.ok, true, `Test-Admin nicht befördert: ${JSON.stringify(promote.data)}`);

    const admin = await signIn(email, password);
    await setSwitch(false);
    for (const table of TD_TABLES) {
      assert.ok((await rowCount(table, admin.token)) >= 1, `${table}: Admin sieht Zeile nicht`);
    }
    const rpc = await rest("POST", "rpc/set_training_data_public", {
      token: admin.token,
      body: { aid: athlete.userId, val: true },
    });
    assert.equal(rpc.ok, true, `Admin-RPC fehlgeschlagen: ${JSON.stringify(rpc.data)}`);
    assert.equal(await ownSwitch(), true);
    await setSwitch(false);
  });

  // --- athlete_wahoo_tokens (0080, Fahrplan 19 B1) ----------------------
  // Tokens der Wahoo-Cloud-API: nur service_role, kein Grant für
  // authenticated/anon. Fehlender Grant liefert einen echten Fehler (403),
  // keinen leeren 200 — `.ok` ist hier ein verlässlicher Test.
  test("athlete_wahoo_tokens: nur service_role darf lesen/schreiben, Athlet und anon nicht", async (t) => {
    const svc = ENV.SUPABASE_SERVICE_ROLE_KEY;
    if (!svc) {
      return t.skip("SUPABASE_SERVICE_ROLE_KEY fehlt in .env — Wahoo-Token-Test übersprungen");
    }
    const existing = await rest("GET", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
      token: svc,
    });
    assert.equal(
      existing.ok,
      true,
      `Tabelle athlete_wahoo_tokens fehlt (0080 eingespielt?): ${JSON.stringify(existing.data)}`
    );
    if (existing.data.length > 0) {
      return t.skip(
        "echte Wahoo-Verbindung für den Test-Athleten vorhanden — Zeile wird nicht angetastet"
      );
    }

    const row = {
      profile_id: athlete.userId,
      access_token: "test-access",
      refresh_token: "test-refresh",
      expires_at: "2099-01-01T00:00:00Z",
      scope: "user_read workouts_read",
    };
    try {
      const insert = await rest("POST", "athlete_wahoo_tokens", { token: svc, body: row });
      assert.equal(insert.ok, true, `service_role darf anlegen: ${JSON.stringify(insert.data)}`);

      const read = await rest("GET", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
        token: svc,
      });
      assert.equal(read.data?.[0]?.access_token, "test-access", "service_role liest die Zeile");

      const ownRead = await rest("GET", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
        token: athlete.token,
      });
      assert.equal(ownRead.ok, false, "Athlet darf eigene Wahoo-Tokens nicht lesen (kein GRANT)");

      const ownWrite = await rest("POST", "athlete_wahoo_tokens?on_conflict=profile_id", {
        token: athlete.token,
        body: { ...row, access_token: "hijack" },
        prefer: "resolution=merge-duplicates,return=representation",
      });
      assert.equal(ownWrite.ok, false, "Athlet darf Wahoo-Tokens nicht schreiben (kein GRANT)");

      const ownPatch = await rest("PATCH", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
        token: athlete.token,
        body: { access_token: "hijack" },
      });
      assert.ok(
        !ownPatch.ok || (ownPatch.data?.length ?? 0) === 0,
        "Athlet darf Wahoo-Tokens nicht ändern"
      );

      const anonRead = await rest("GET", "athlete_wahoo_tokens");
      assert.equal(anonRead.ok, false, "anon darf Wahoo-Tokens nicht lesen (kein GRANT)");

      const after = await rest("GET", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
        token: svc,
      });
      assert.equal(after.data?.[0]?.access_token, "test-access", "Zeile blieb unverändert");
    } finally {
      const del = await rest("DELETE", `athlete_wahoo_tokens?profile_id=eq.${athlete.userId}`, {
        token: svc,
        prefer: "return=minimal",
      });
      if (!del.ok) throw new Error("athlete_wahoo_tokens-Testzeile nicht gelöscht");
    }
  });
}
