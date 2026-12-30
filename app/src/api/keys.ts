/** Zentrale Query-Key-Fabrik (Etappe 2b).
 *
 *  Der Grund, warum das an EINER Stelle steht: die Keys tragen die
 *  `athleteId`, und genau das ersetzt den `loadedForAthleteId`-/requestGuard-
 *  Apparat der alten `state/*.js`-Module. Dort musste jede Antwort selbst
 *  prüfen, ob sie noch zum aktuell angezeigten Athleten gehört (sonst schrieb
 *  eine überholte Antwort fremde Daten in den geteilten Modul-State). Mit
 *  keyed Queries kann das strukturell nicht mehr passieren — eine Antwort
 *  landet immer nur unter ihrem eigenen Key.
 *
 *  Voraussetzung dafür ist, dass niemand Keys ad hoc zusammensetzt: ein
 *  getipptes `["planCards", id]` neben einem `["plan-cards", id]` wären zwei
 *  Caches derselben Daten. Deshalb ausschließlich über diese Fabrik. */
export const qk = {
  /** athleteId ("athlete1"/"athlete2") → Supabase-Profil-UUID */
  athleteProfileId: (athleteId: string) => ["athlete-profile-id", athleteId] as const,
  /** plan_offset_weeks (Migration 0026) des betrachteten Athleten — mit
   *  Viewer-UID, weil der Wert autorisierungsabhängig ist (Nicht-Coach → 0). */
  athletePlanOffset: (userId: string, athleteId: string) =>
    ["athlete-plan-offset", userId, athleteId] as const,
  /** Sportarten (Migration 0052, Fahrplan 21 E2) des betrachteten Athleten —
   *  mit Viewer-UID, weil der Wert beim gecoachten Fremdathleten über
   *  `profiles_visible` (Trainer-Sicht) autorisierungsabhängig ist. */
  athleteSports: (userId: string, athleteId: string) =>
    ["athlete-sports", userId, athleteId] as const,
  /** Profil des eingeloggten Users (Session-gebunden, nicht Toggle-gebunden) */
  profile: (userId: string) => ["profile", userId] as const,
  /** Die privaten profiles_own-Felder (Geburtsdatum, Ruhepuls, Geschlecht,
   *  Größe, Gewicht, hrMax) des eingeloggten Users (Migration 0039,
   *  Fahrplan 17 E2/E3) — eigener Key, weil eine andere View als
   *  qk.profile() dahintersteht. */
  profileBasics: (userId: string) => ["profile-basics", userId] as const,

  planCards: (athleteId: string) => ["plan-cards", athleteId] as const,
  /** Aktive training_plans-Zeile des betrachteten Athleten (Fahrplan 8 E6/E7).
   *  athletenscharf wie planCards — eine Antwort kann nicht im Cache eines
   *  anderen Athleten landen. `sport` seit Fahrplan 14 E4 Teil des Schlüssels
   *  (default "ride") — ein Athlet kann pro Sportart einen eigenen aktiven
   *  Plan haben (Migration 0038), Rad-/Lauf-Cache dürfen sich nicht
   *  überschreiben. */
  activeTrainingPlan: (athleteId: string, sport: "ride" | "run" | "swim" = "ride") =>
    ["active-training-plan", athleteId, sport] as const,
  /** Alle aktiven Pläne einer Plan-Gruppe (Fahrplan 44 E6, „Plan anpassen"). */
  planGroup: (athleteId: string, planGroupId: string) => ["plan-group", athleteId, planGroupId] as const,
  /** Präfix aller Gruppen-Abfragen eines Athleten — zum Leeren nach jedem Schreiben, das eine Gruppe ändert. */
  planGroups: (athleteId: string) => ["plan-group", athleteId] as const,
  events: (athleteId: string) => ["events", athleteId] as const,
  proposals: (athleteId: string) => ["proposals", athleteId] as const,
  /** Verlauf der KI-Coach-Runden eines Athleten (Tabelle coach_exchanges,
   *  Migration 0034, Fahrplan 9). Athletenscharf wie proposals — der Ausgang
   *  jeder Zeile wird beim Laden aus qk.proposals(athleteId) gejoint. */
  coachExchanges: (athleteId: string) => ["coach-exchanges", athleteId] as const,

  /** Check-in des EINGELOGGTEN Users — hängt an der auth.uid(), nicht am
   *  Athleten-Toggle (s. state/wellbeing.js: der Toggle betrifft ihn
   *  bewusst nicht). */
  wellbeingRange: (userId: string, fromIso: string, toIso: string) =>
    ["wellbeing", userId, fromIso, toIso] as const,
  /** Freigegebener Check-in eines BELIEBIGEN Athleten (öffentliche View) */
  wellbeingShared: (athleteId: string, isoDate: string) =>
    ["wellbeing-shared", athleteId, isoDate] as const,

  /** Darf der eingeloggte User für diesen Athleten schreiben? Hängt an
   *  beiden Seiten — Session-Wechsel und Toggle-Wechsel müssen je einen
   *  eigenen Eintrag ergeben. */
  writeAuthorization: (userId: string | null, athleteId: string) =>
    ["write-authorization", userId, athleteId] as const,

  /** Ist der eingeloggte User der Trainer DIESES Athleten (+ dessen
   *  Supabase-Profil-UUID für trainer_view_prefs)? Etappe 7a. */
  trainerContext: (userId: string | null, athleteId: string) =>
    ["trainer-context", userId, athleteId] as const,
  /** Kacheln-Auswahl der Trainer-Leiste, pro Trainer-Athlet-Paar. */
  trainerViewPrefs: (trainerId: string, athleteProfileId: string) =>
    ["trainer-view-prefs", trainerId, athleteProfileId] as const,

  /** JSON-Pipeline (5.5): die per Cron erzeugten data/*.json */
  rides: (athleteId: string) => ["rides", athleteId] as const,
  /** Stammdaten eines Eintrags ohne Platz in config.ts (Fahrplan 26 E3). */
  athleteConfig: (athleteId: string) => ["athlete-config", athleteId] as const,

  /** Export-Richtungsvorgabe (Etappe 7c) — Preset+Zielevent, ein Eintrag pro
   *  eingeloggtem Profil. */
  exportPrefs: (profileId: string) => ["export-prefs", profileId] as const,
  /** Leiterzustand (aktive Formate × Stufe × Nachbarn) des eingeloggten
   *  Profils, für die Export-Panel-Zeile und das Briefing-Gedächtnis. */
  ladderState: (profileId: string) => ["ladder-state", profileId] as const,
  /** FTP-Historie des eingeloggten Profils. */
  ftpHistory: (profileId: string) => ["ftp-history", profileId] as const,
  /** Aktive Ziele des eingeloggten Profils (Settings, Etappe 9). */
  goals: (profileId: string) => ["goals", profileId] as const,
  /** Ernährung-Ziele (nutrition_goals, append-only). */
  nutritionGoals: (profileId: string) => ["nutrition-goals", profileId] as const,
  /** Essensplan (meal_plan_entries, Migration 0064) des eingeloggten Profils
   *  im Zeitraum [from, to]. Der Präfix `mealPlanAll` erlaubt, nach einem
   *  Schreibzugriff alle Zeiträume eines Profils auf einmal zu invalidieren. */
  mealPlanAll: (profileId: string) => ["meal-plan", profileId] as const,
  mealPlan: (profileId: string, fromIso: string, toIso: string) =>
    ["meal-plan", profileId, fromIso, toIso] as const,
  /** Rezept-Pool (Tabelle recipes) je Status — gemeinsame Bibliothek, nicht
   *  profilgebunden. */
  recipes: (status: string) => ["recipes", status] as const,
  /** Eigene Einreichungen (alle Status). Beginnt mit "recipes", damit jede
   *  Einreich-/Änderungs-/Rückzugs-Mutation sie mit ["recipes"] mit invalidiert. */
  mySubmissions: (userId: string) => ["recipes", "mine", userId] as const,
  /** Schnitt + Anzahl der Sterne je freigegebenem Rezept (View recipe_rating_stats).
   *  Beginnt mit "recipes", damit eine Bewertung mit ["recipes"] mit invalidiert wird. */
  recipeRatingStats: () => ["recipes", "rating-stats"] as const,
  /** Eigene Sterne-Bewertungen (nur die eigene Zeile ist lesbar). */
  myRecipeRatings: (userId: string) => ["recipes", "my-ratings", userId] as const,
  /** Daumen-Zahlen je Rezept in Prüfung (View recipe_vote_stats). Beginnt mit "recipes",
   *  damit ein Daumen oder eine Entscheidung mit ["recipes"] mit invalidiert wird. */
  recipeVoteStats: () => ["recipes", "vote-stats"] as const,
  /** Eigene Daumen (nur die eigene Zeile ist lesbar). */
  myRecipeVotes: (userId: string) => ["recipes", "my-votes", userId] as const,
  /** Kommentare eines Rezepts samt Daumen-Zahlen und eigenem Daumen (View recipe_comment_feed).
   *  Beginnt mit "recipes", damit eine Rezept-Entscheidung (Ablehnen blendet die Kommentare aus)
   *  sie mit ["recipes"] mit invalidiert. */
  recipeComments: (recipeId: string) => ["recipes", "comments", recipeId] as const,
  /** Zutaten-Suche der Rezept-Einreichung (admin-api GET /api/ingredients) —
   *  Tabelle ist für alle gleich, deshalb nur der Suchtext im Key. */
  ingredientSearch: (query: string) => ["ingredient-search", query] as const,
  /** Formatkatalog + Aktiv-Status des eingeloggten Profils (Settings,
   *  Etappe 9) — anders als qk.ladderState() der VOLLE Katalog, nicht nur
   *  die aktiven Formate. */
  athleteFormats: (profileId: string) => ["athlete-formats", profileId] as const,
  /** Voller session_formats-Katalog für den Admin-Editor (Fahrplan 8 E11).
   *  Nicht profil-gebunden — der Katalog ist athletenunabhängig. */
  sessionFormatCatalog: () => ["session-format-catalog"] as const,
  /** Blockstart-Dialog-Erkennung (E2) — hängt zusätzlich an einem
   *  Cards-Fingerprint, weil ein Kartenwechsel (Verschieben/Anlegen) das
   *  Blockziel verschieben kann, ohne dass sich profileId/athleteId ändern. */
  blockTransition: (profileId: string, cardsFingerprint: string) =>
    ["block-transition", profileId, cardsFingerprint] as const,

  /** intervals.icu-Zugangsdaten des eingeloggten Users (Wahoo-Push +
   *  Streams-Abruf, Migration 0019). */
  intervalsCredentials: (userId: string) => ["intervals-credentials", userId] as const,
  /** Grober Standort des eingeloggten Users für die Sync-Wettervorschau
   *  (Tabelle athlete_sync_config, Migration 0023, Fahrplan 7 CRED2). */
  syncLocation: (userId: string) => ["sync-location", userId] as const,
  trainingDataPublic: (userId: string) => ["training-data-public", userId] as const,
  /** Intervall-Kadenz-Ziel des eingeloggten Users (Push-Text, .zwo,
   *  Analyse-Anzeige — Tabelle athlete_sync_config, Migration 0036,
   *  Fahrplan 11). */
  cadenceTarget: (userId: string) => ["cadence-target", userId] as const,
  /** Sekunden-Rohdaten (Watt/Puls) einer einzelnen intervals.icu-Aktivität —
   *  ändert sich nach Abschluss der Fahrt nie mehr (s. useActivityStreams). */
  activityStreams: (activityId: string) => ["activity-streams", activityId] as const,

  /** Anzeigename des verknüpften Trainers (Settings, Bereich "Daten") —
   *  gehört NICHT an qk.profile(), weil coachId ein anderes Profil betrifft
   *  als das gerade geladene. */
  coachName: (coachId: string) => ["coach-name", coachId] as const,
  /** Account-Löschantrag des eingeloggten Profils (Settings, Bereich
   *  "Datenschutz & Account"), Migration 0021. */
  accountDeletionRequest: (userId: string) => ["account-deletion-request", userId] as const,
  /** Wahoo-Verbindungsstatus des eingeloggten Users (Settings, Fahrplan 19 B3). */
  wahooStatus: (userId: string) => ["wahoo-status", userId] as const,
  /** Hero-Kachel-Anordnung (2D-Positionen) des eingeloggten Profils, JE
   *  angesehenem Athleten-Tab (athleteId = interne App-Kennung, "athlete1"
   *  etc. — Migration 0030 + 0032 + 0033). */
  heroLayout: (profileId: string, athleteId: string) => ["hero-layout", profileId, athleteId] as const,
  /** Zwei-Faktor-Faktoren (Supabase Auth MFA) des eingeloggten Users. */
  mfaFactors: (userId: string) => ["mfa-factors", userId] as const,
  /** Iterations-Zeitpunkte für den Bike-Fit-Marker im Fahrtenbuch (Fahrplan 16
   *  E9/OF-4) — athletenscharf wie qk.events(). */
  bikefitMarkerDates: (athleteId: string) => ["bikefit-marker-dates", athleteId] as const,
  /** Eigene Ausrüstung (Räder, Rollen, Teile, Schuhe) des eingeloggten Users. */
  equipment: (userId: string) => ["equipment", userId] as const,
  /** Wartungsintervalle der eigenen Ausrüstung (Fahrplan 35). */
  equipmentIntervals: (userId: string) => ["equipment-intervals", userId] as const,
  /** Servicebuch der eigenen Ausrüstung. */
  equipmentServiceLog: (userId: string) => ["equipment-service-log", userId] as const,
  /** Von Hand zugeordnete Fahrten: Fahrt-Schlüssel → eigenes Rad, Rolle oder Schuh. */
  rideEquipment: (userId: string) => ["ride-equipment", userId] as const,
  /** Gemeinsame Teile-Liste je Teile-Art, nicht profilgebunden. */
  partCatalog: (partType: string) => ["part-catalog", partType] as const,
  /** Teile aller Athleten, die noch nicht in der Liste stehen (nur Admin). */
  placeholderParts: () => ["placeholder-parts"] as const,
  /** Räder eines beliebigen angezeigten Athleten OHNE private Felder (Sicht equipment_public,
   *  Migration 0086) — Bike-Fit-Tab, athletenscharf wie qk.events(). */
  bikesPublic: (athleteId: string) => ["bikes-public", athleteId] as const,
  /** Aktives Fitting eines Rads (höchstens eines pro Rad, B4). */
  activeFitting: (bikeId: string) => ["active-fitting", bikeId] as const,
  /** Iterationen eines Fittings, sequenzsortiert. */
  fittingIterations: (fittingId: string) => ["fitting-iterations", fittingId] as const,
} as const;
