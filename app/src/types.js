/* ============================================================
   TYPES.JS — Zentrale JSDoc-Typdefinitionen
   Kein Laufzeit-Code. Wird von jsconfig.json ("checkJs") genutzt,
   damit der Editor Typfehler anzeigt — ohne Build-Step.
   ============================================================ */

/**
 * Eine einzelne Fahrt, wie sie in data/rides.json liegt und vom
 * Frontend konsumiert wird.
 * @typedef {Object} Ride
 * @property {number} [id]
 * @property {string} dateISO      ISO-Datum (YYYY-MM-DD)
 * @property {string} [date]       Roh-Datum aus der Quelle (identisch zu dateISO)
 * @property {string} [dateShort]  DD.MM für Anzeige
 * @property {string} [startTime]  start_date_local aus intervals.icu (Tiebreaker)
 * @property {string|null} [activityId]  intervals.icu Activity-ID als String
 *                                  (Cache-Schlüssel in intervalBlockCache ist
 *                                  ebenfalls String(act.id)) — fehlt/null bei
 *                                  Notion-Fahrten (Plan 1, keine intervals.icu-Quelle)
 * @property {string} [week]       Notion-Plan-Woche ("W1", …, historisch) oder
 *                                  ISO-Kalenderwoche ("2026-KW31", seit dem Umbau
 *                                  "Plan 1/2 → Kalenderwoche") — fehlt bei Vergleichsdaten
 * @property {string|null} [phase]
 * @property {string} [dataSource]  "notion" | "intervals" — Herkunft der Rohdaten,
 *                                  athletenunabhängig (Athlet 1 Notion-Ära vs.
 *                                  intervals.icu-Ära; Athlet 2 immer "intervals")
 * @property {"ride"|"run"|"swim"|"other"} [sport]  Sportart der Aktivität
 *                                  (Fahrplan 10, Vertrag V1/V2). Optional/non-breaking:
 *                                  fehlt in Alt-Payloads und bei Bestandsathleten vor
 *                                  dem nächsten Sync — überall als "ride" gelesen
 *                                  (app/src/core/activity-sport.js). Die Rad-Bestands-
 *                                  athleten (1/2/4) tragen ausschließlich "ride".
 * @property {boolean} [indoor]    Drinnen (Rolle, Laufband, virtuell). Fehlt in Alt-
 *                                  Payloads und gilt dann als draußen (Fahrplan 35 V5)
 * @property {string} [name]
 * @property {string} [typ]           Anzeige-Typ (Priorität: subjective > Ist-Typerkennung >
 *                                     Plan > IF-Ableitung, s. typSource)
 * @property {string|null} [typPlanned]   Typ der Plankarte dieses Tages, sonst null
 * @property {string|null} [typDetected]  Ergebnis der datenbasierten Ist-Typerkennung
 *                                         (core/session-classify.js::classifySession) —
 *                                         null bei zu dünner Datenlage (z.B. keine
 *                                         Leistungsdaten); ist in diesem Fall auch der
 *                                         Wert, der (nach subjective) in `typ` landet
 * @property {{type:string|null, confidence:"hoch"|"mittel"|"niedrig",
 *   signals:Array<{label:string,value:string|number|null,note?:string}>,
 *   rule:string}} [typDetection]  Volles Klassifikations-Ergebnis (Begründung
 *                                  für die Anzeige) — `typDetected` ist nur dessen `type`
 * @property {"subjective"|"detected"|"plan"|"inferred"} [typSource] Herkunft von `typ`
 *                                  ("inferred" nur noch erreichbar ohne Leistungsdaten
 *                                  UND ohne Plankarte — sonst gewinnt "detected")
 * @property {RideCompliance} [compliance] Soll-Ist-Matching gegen die zugehörige
 *                                  Plankarte (core/compliance-match.js), nur bei
 *                                  echtem Match gesetzt — sonst kein Feld (s. dort)
 * @property {number|null} [km]
 * @property {number|null} [hmProKm]  Höhenmeter pro km (hoehe ÷ km, gerundet) —
 *                                  Steigungsmaß für die EF-Klick-Scatter-Farbkodierung
 * @property {number|null} [min]
 * @property {number|null} [kmh]
 * @property {number|null} [hf]
 * @property {number|null} [hfMax]
 * @property {number|null} [kad]
 * @property {number|null} [watt]
 * @property {number|null} [np]
 * @property {number|null} [ftpWatt]
 * @property {number|null} [trimp]
 * @property {number|null} [tss]
 * @property {number|null} [ctl]
 * @property {number|null} [atl]
 * @property {number|null} [tsb]
 * @property {number|null} [decoupling]
 * @property {number|null} [ruhepuls]
 * @property {number|null} [hrv]
 * @property {string|null} [feel]        Manuelles Befinden (Fahrtenbuch-Dropdown, subjective.json)
 * @property {string} [feelCls]
 * @property {number|null} [rpe]         Perceived Exertion, vom Athleten in intervals.icu eingetragen
 * @property {number|null} [feelIcu]     Feel-Skala aus intervals.icu (nicht zu verwechseln mit `feel`)
 * @property {number|null} [efficiency]  Watt pro Herzschlag (berechnet)
 * @property {Object|null} [weather]
 * @property {string|null} [wetter]
 * @property {Array<number|{id: string, secs: number}>|null} [zoneTimes] Zeit je Leistungszone (intervals.icu)
 * @property {number|null} [eftp] eFTP zum Fahrtzeitpunkt (intervals.icu)
 */

/**
 * Öffentlicher Ramp-Test-Eintrag im rides*.json-Payload — vom Sync
 * geschrieben (scripts/generate-data.js::publicFtpFields, Migration 0025
 * `profiles.ftp_public`), damit die Hero-FTP-Widgets für Besucher dieselben
 * Werte wie für den eingeloggten Athleten zeigen. Teilmenge der
 * ftp_history-Zeile OHNE `note` (privater Freitext), mit synthetischer,
 * stabiler `id` (`ramp-<validFrom>`) statt der echten UUID.
 * Begleitende Payload-Top-Level-Felder: `ftp` (aktuelle gemessene FTP,
 * number|null), `ftpGoal` (aktuelles FTP-Ziel aus der `goals`-Tabelle,
 * number|null — das zuletzt angelegte aktive Ziel, dessen Art „ftp" enthält)
 * und `ftpPublic` (boolean, Default true) — bei `ftpPublic: false` liefert der
 * Sync weder `ftp` noch `ftpGoal` noch `ftpHistory`.
 * @typedef {Object} PublicFtpEntry
 * @property {string} id          synthetisch: "ramp-" + validFrom
 * @property {number} ftpWatt
 * @property {string} validFrom   YYYY-MM-DD
 * @property {string} [source]    immer "ramp-test"
 */

/**
 * Ergebnis des Soll-Ist-Matchings gegen die zugehörige Plankarte
 * (core/compliance-match.js::computeCompliance, D3 in
 * docs/konzept-progressionssteuerung.md). Nur vorhanden, wenn eine
 * matchbare Karte (workout_structure, nicht ausgefallen, kein rest) UND
 * bereits gecachte Segmente für die Fahrt existierten.
 * @typedef {Object} RideCompliance
 * @property {string} matchedCardId          plan_cards.id der gematchten Karte
 * @property {number} plannedZoneTime_s      Soll-Zeit in Zone (set) bzw. Soll-Over-Zeit (alternating), Sekunden
 * @property {number} actualZoneTime_s       tatsächliche Zeit/Over-Zeit, Sekunden
 * @property {number} intervalsPlanned       Anzahl geplanter matchbarer Einheiten (set-Reps + alternating-Reps)
 * @property {number} intervalsCompleted     davon als erfüllt gewertet
 * @property {number} fadePct                mittlere Leistung letztes vs. erstes beobachtetes Intervall, in %
 * @property {"green"|"yellow"|"red"} rating
 * @property {string} rule                   auslösende Bedingung im Klartext (Regelcode)
 * @property {Array<ComplianceInterval>} matched  Soll-Ist je matchbarem Intervall,
 *                                  zeitlich geordnet (core/compliance-match.js,
 *                                  UI-Intervalltabelle ui/planned.js)
 * @property {true} [derived]        nur vorhanden (immer `true`), wenn die zugrunde
 *                                  liegende workout_structure NICHT aus der
 *                                  Plankarte stammt, sondern aus deren Freitext-
 *                                  Titel abgeleitet wurde (core/workout-structure-
 *                                  derive.js, scripts/lib/compliance.js::
 *                                  resolveEvaluableCard) — fehlt bei einer
 *                                  regulären Karte komplett, nie `false`
 * @property {string} [matchedFormatId]  session_formats.id, aus derselben
 *                                  workout_structure abgeleitet (Ride↔Format-
 *                                  Brücke, core/session-format-match.js::
 *                                  inferFormatId, scripts/lib/compliance.js) —
 *                                  fehlt, wenn die Struktur nicht eindeutig
 *                                  einem Katalogformat zuzuordnen ist (kein
 *                                  Rateverfahren, s. dortiger Kopfkommentar)
 */

/**
 * Ein einzelnes gematchtes Intervall innerhalb einer RideCompliance.
 * @typedef {Object} ComplianceInterval
 * @property {"set"|"alternating"} kind
 * @property {boolean} fulfilled
 * @property {number} plannedDurationS   Soll-Dauer (set) bzw. Soll-Over-Zeit (alternating), Sekunden
 * @property {number} actualDurationS    Ist-Dauer bzw. Ist-Over-Zeit, Sekunden
 * @property {number} plannedWatts       Zielwatt (set) bzw. Over-Zielwatt (alternating)
 * @property {number|null} avgWatts      gemessene mittlere Leistung, null ohne Ist-Block
 * @property {number|null} [avgHr]       gemessene mittlere Herzfrequenz im Ist-Block (dauergewichtet
 *                                  über die Segmente MIT HF), null ohne Ist-Block oder ganz ohne
 *                                  HF-Daten — Intervall-Soll/Ist-Puls (Punkt 6 der 6-Punkte-Liste).
 *                                  Fehlt ganz bei Fahrten, die vor dem HF-Backfill des Block-Caches
 *                                  synchronisiert wurden
 * @property {number|null} [startSec]    Beginn des Ist-Blocks in Sekunden ab Fahrtbeginn, null ohne Ist-Block
 * @property {number|null} [endSec]      Ende des Ist-Blocks in Sekunden ab Fahrtbeginn, null ohne Ist-Block
 *                                  (startSec/endSec ermöglichen die zeit-ausgerichtete Ziel-Linie im
 *                                  Done-Detail-Chart, s. docs/offene-punkte.md; fehlen bei
 *                                  vor-Backfill synchronisierten Fahrten)
 */

/**
 * Ein Wellness-Tag (Schlaf, HRV, Ruhepuls) aus intervals.icu.
 * @typedef {Object} WellnessDay
 * @property {string} date
 * @property {string} [dateISO]
 * @property {string} [dateShort]
 * @property {number|null} [sleepHours]
 * @property {number|null} [sleepScore]      gemessener Schlafqualitäts-Score (intervals.icu `sleepScore`), nicht die Dauer
 * @property {number|null} [avgSleepingHR]
 * @property {number|null} [restingHR]
 * @property {number|null} [hrv]
 * @property {"sdnn"|"rmssd"|null} [hrvMethod]  HRV-Messmethode der Reihe — SDNN (Apple Health) oder rMSSD (Garmin), nie gemischt (scripts/lib/wellness.js::pickHrvMethod)
 * @property {number|null} [weight]          kg (Apple Health → intervals.icu)
 * @property {number|null} [bodyFat]         %
 * @property {number|null} [activeEnergy]     aktiv verbrannte kcal (Apple Health)
 * @property {number|null} [restingEnergy]    Grundumsatz-kcal (Apple Health)
 * @property {number|null} [kcalConsumed]     aufgenommene kcal (Zufuhr)
 * @property {number|null} [hydration]       Hydrations-Score (intervals.icu)
 * @property {number|null} [hydrationVolume] ml
 * @property {number|null} [eftp]            eFTP (Ride) aus Wellness-sportInfo
 */

/**
 * Letztes Update je Readiness-Metrik (core/readiness.js) — ein Kalenderdatum,
 * KEIN Wall-Clock-Zeitstempel: intervals.icu liefert pro Wellness-Feld keine
 * Uhrzeit, nur Tagesgranularität (siehe scripts/lib/wellness.js::lastFieldDates).
 * @typedef {Object} WellnessMeta
 * @property {Object} lastUpdated
 * @property {string|null} lastUpdated.hrv
 * @property {string|null} lastUpdated.restingHR
 * @property {string|null} lastUpdated.sleepHours
 */

/**
 * Wochen-Aggregat aus core/aggregate.js.
 * @typedef {Object} WeekAggregate
 * @property {string} week
 * @property {string|null} phase
 * @property {number} rides
 * @property {number} km
 * @property {number} min
 * @property {number} trimp
 * @property {number|null} avgHF
 * @property {number|null} avgKad
 * @property {number|null} avgEff
 */

/**
 * Einheitlicher Fehler in Result-Objekten.
 * Codes: "HTTP" | "NETWORK" | "TOKEN_INVALID" | "SCHEMA" | "NO_DATA" | "UNKNOWN"
 * @typedef {Object} AppError
 * @property {string} code
 * @property {string} message
 * @property {unknown} [cause]
 */

/**
 * Einheitlicher Rückgabetyp für fehlbare Operationen (Laden, Schreiben, API-Calls).
 * Statt gemischter String-Rückgaben: immer { ok } prüfen, bei !ok liegt error vor.
 * @typedef {Object} Result
 * @property {boolean} ok
 * @property {AppError} [error]  Nur gesetzt wenn ok === false
 * @property {boolean} [skipped]  Nur bei ok === true: Operation war idempotent
 *   ohne Wirkung (z.B. Wahoo-Push übersprungen, weil das Workout für dieses
 *   Datum bereits existiert) — kein Fehler, aber vom UI abweichend anzuzeigen.
 */

/**
 * Ergebnis von Data.load(): Result plus Herkunft der Daten.
 * @typedef {Result & { source: "json"|"static"|"none", updated?: string }} LoadResult
 */

export {};

/* ── Recipe types (Migration 0060, Fahrplan 23 E0) ─────────────── */

/**
 * Quellen eines Rezepts.
 * @typedef {"own"|"spoonacular"|"athlete"} RecipeSource
 */

/**
 * Status eines Rezepts.
 * @typedef {"pending"|"approved"|"rejected"} RecipeStatus
 */

/**
 * Mahlzeit-Typ.
 * @typedef {"breakfast"|"lunch"|"dinner"|"snack"} MealType
 */

/**
 * Diät-Tag.
 * @typedef {"veg"|"vegan"|"glutenfrei"|"omnivor"} DietTag
 */

/**
 * Ein einzelner Zutateneintrag eines Rezepts.
 * @typedef {Object} RecipeIngredient
 * @property {string} name
 * @property {number} amount
 * @property {string} unit
 * @property {string} category  — Einkaufslisten-Gruppierung (E6)
 */

/**
 * Ein einzelner Zubereitungsschritt.
 * @typedef {Object} RecipeInstruction
 * @property {string} text
 * @property {number} [timerSeconds]  Timer optional (E0-Schema)
 */

/**
 * Nährwerte pro Portion.
 * @typedef {Object} RecipeNutrition
 * @property {number} kcal
 * @property {number} protein
 * @property {number} carbs
 * @property {number} fat
 */

/**
 * Ein Rezept aus der Shared Library (public.recipes).
 * @typedef {Object} Recipe
 * @property {string} id
 * @property {"own"|"spoonacular"|"athlete"} source
 * @property {string|null} externalId        Spoonacular-Dedup-Schlüssel
 * @property {string|null} submittedBy       profile_id, nur bei source='athlete'
 * @property {"pending"|"approved"|"rejected"} status
 * @property {string|null} rejectionReason
 * @property {string} title
 * @property {Array<"breakfast"|"lunch"|"dinner"|"snack">} mealType
 * @property {Array<"veg"|"vegan"|"glutenfrei"|"omnivor">|null} dietTags
 * @property {Array<import("./core/nutrition-taxonomy").AllergenKey>} containsTags
 * @property {number} servings
 * @property {RecipeIngredient[]|null} ingredients
 * @property {RecipeInstruction[]|null} instructions
 * @property {RecipeNutrition|null} nutrition
 * @property {string|null} imageUrl
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * Intoleranz-Eintrag eines Profils — Array von Keys aus der
 * EU-Allergen-Taxonomie (core/nutrition-taxonomy.js).
 * Leeres Array = "keine Intoleranzen" (E21).
 * Validierung auf App-Ebene, kein DB-Check (Migration 0059).
 * @typedef {Array<import("./core/nutrition-taxonomy").AllergenKey>} ProfileIntolerance
 */

/* ── Nutrition result types (Fahrplan 23, E1+E2) ─────────── */

/**
 * Ergebnis von estimateDailyTarget().
 * @typedef {Object} NutritionTargetResult
 * @property {true} ok
 * @property {number} bmr  kcal/Tag
 * @property {"cunningham-1980"|"ten-haaf-2014"} formula  verwendete Formel
 * @property {"cunningham-1980"|"ten-haaf-2014"} source  Schlüssel in nutrition-sources.js
 * @property {string} note  Schätzungshinweis
 * @property {string[]} hints  Hinweise zur Unsicherheit (deutscher Wortlaut)
 * @property {string|null} bodyFatDate  Datum des Körperfett-Werts (nur Cunningham)
 */

/**
 * Ergebnis von redSFloor().
 * @typedef {Object} RedSFloorResult
 * @property {true} ok
 * @property {number} floorKcal
 * @property {number} ffm
 * @property {"ioc-reds-2023"} source
 * @property {boolean} bodyFatAssumed
 * @property {boolean} sexAssumed
 * @property {string} note
 */

/**
 * Ergebnis von estimateCarbTarget().
 * @typedef {Object} CarbTargetResult
 * @property {true} ok
 * @property {[number,number]} band  g/kg-Band
 * @property {[number,number]} gramRange  Gewicht x Band
 * @property {"acsm-and-2016"} source
 * @property {string} note
 */

/**
 * Ergebnis von estimateDailyGoal().
 * @typedef {Object} DailyGoalResult
 * @property {true} ok
 * @property {number} target  finales Tagesziel (kcal), ggf. durch RED-S-Floor gecapped
 * @property {number} bmr  Grundumsatz (kcal)
 * @property {"cunningham-1980"|"ten-haaf-2014"} formula  verwendete Grundumsatz-Formel
 * @property {string[]} hints  Hinweise zur Unsicherheit der Formel (deutscher Wortlaut)
 * @property {string|null} bodyFatDate  Datum des Körperfett-Werts (nur Cunningham), sonst null
 * @property {number} adjustment  Anpassung aus pace_per_week_kg (kcal), 0 wenn keine
 * @property {number|null} floor  RED-S-Floor (kcal), null wenn nicht berechenbar
 * @property {boolean} capped  true, wenn target durch RED-S-Floor angehoben wurde
 * @property {string[]} source  verwendete Quellen-Schlüssel
 * @property {string} note  beschreibender Text
 */

/**
 * Ernährungsziel (nutrition_goals, append-only).
 * @typedef {Object} NutritionGoal
 * @property {string} id
 * @property {string} profileId
 * @property {"lose"|"gain"|"maintain"} goalType
 * @property {number|null} targetWeightKg
 * @property {number|null} pacePerWeekKg
 * @property {string|null} targetDate
 * @property {string} createdAt
 */

/**
 * Eintrag im Essensplan (meal_plan_entries, Migration 0064).
 * @typedef {Object} MealPlanEntry
 * @property {string} id
 * @property {string} athleteId  Profil-UUID
 * @property {string} date  ISO-Datum YYYY-MM-DD
 * @property {"breakfast"|"lunch"|"dinner"|"snack"} mealSlot
 * @property {string} recipeId
 * @property {number} servings  > 0, eigene Portionen (zählen für kcal/Eiweiß)
 * @property {number} extraServings  >= 0, Gäste-Portionen (Migration 0074; Kochmenge + Einkaufsliste)
 * @property {string} createdAt
 * @property {string} updatedAt
 */

/**
 * Eingabe für einen Essensplan-Eintrag (Upsert auf athlete_id+date+meal_slot).
 * @typedef {Object} MealPlanEntryInput
 * @property {string} athleteId
 * @property {string} date
 * @property {"breakfast"|"lunch"|"dinner"|"snack"} mealSlot
 * @property {string} recipeId
 * @property {number} servings
 * @property {number} [extraServings]  Standard 0
 */

/**
 * Eingabe für ein neues Ernährungsziel.
 * @typedef {Object} NutritionGoalInput
 * @property {"lose"|"gain"|"maintain"} goalType
 * @property {number|null} [targetWeightKg]
 * @property {number|null} [pacePerWeekKg]
 * @property {string|null} [targetDate]
 */

/**
 * Ein Koch-Timer (E7a).
 * @typedef {Object} CookTimer
 * @property {string} id          Eindeutige ID
 * @property {string} label       Anzeigetext (z. B. "Nudeln kochen")
 * @property {number} durationSeconds  Dauer in Sekunden
 * @property {number} [endAt]     Unix-Timestamp (ms) des Ablaufzeitpunkts.
 *                                Fehlt bei UNSTARTED (nach resetTimer).
 */

export {};
