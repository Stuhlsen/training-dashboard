import type { ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { EnvBadge } from "./EnvBadge";
import { Footer } from "./Footer";
import { AthleteToggle } from "./AthleteToggle";
import { SportToggle } from "./SportToggle";
import { UserMenu } from "./UserMenu";
import { PILL_BUTTON_STYLE } from "./pill-style";
import { useAuth } from "../api/auth/useAuth";
// api/ direkt statt über hooks/-Orchestrierung: schmale, bewusste Ausnahme
// wie `auth` oben — useActiveAthlete ist ein reiner localStorage-Hook ohne
// I/O (AGENTS.md-Abhängigkeitstabelle).
import { useActiveAthlete } from "../api/hooks/useActiveAthlete";
import { useAthleteSports } from "../api/hooks/useAthleteSports";
import { useAthleteOptions } from "../api/hooks/useAthleteOptions";
// hooks/-Schicht: darf api/ laden (AGENTS.md). Damit muss UserMenu (components/)
// den Namen nicht selbst aus api/hooks holen — bekommt ihn als Prop.
import { useAccountLabel } from "../hooks/account-label";
import { useEquipmentAccess } from "../hooks/useEquipmentAccess";
import { EquipmentNavLabel } from "./EquipmentNavLabel";
import { CookTimerProvider } from "./CookTimerProvider";
import { RunningTimersBar } from "./RunningTimersBar";

interface NavItem {
  to: string;
  label: ReactNode;
  end?: boolean;
}

/** "Settings" bewusst NICHT hier — sitzt rechts bei den User-Funktionen
 *  (Abmelden/Anmelden), nicht bei den Inhalts-Tabs (Review-Kommentar,
 *  Hero-Tab-Redesign 23.08.2026). */
const BASE_NAV_ITEMS: NavItem[] = [
  { to: "/app", label: "Hero", end: true },
  { to: "/app/planning", label: "Planungstab" },
  { to: "/app/log", label: "Fahrtenbuch" },
  { to: "/app/analysis", label: "Analyse" },
  { to: "/app/events", label: "Events" },
  // Fahrplan 23 E29: für ALLE Athleten (nicht an hasCycling gebunden),
  // hinter "Events", vor dem bedingten "Bike-Fit"
  { to: "/app/nutrition", label: "Ernährung" },
];

/** Gemeinsame Kopfzeile für alle Hauptseiten (Etappe 11a) — vorher nacktes
 *  HTML ohne jede Gestaltung. Pill-Optik/Glass-Sticky-Bar aus
 *  assets/css/components.css::.tabs/.tab-btn übernommen, aber an die
 *  bereits im React-Port etablierte Pill-Konvention angeglichen (heller
 *  Overlay-Fill statt vollflächigem `--accent`, s. AthleteToggle.tsx/
 *  WellnessChart.tsx-Metrik-Umschalter) statt eine zweite, abweichende
 *  Pill-Optik einzuführen. */
export function Layout() {
  const { session, signOut } = useAuth();
  const { activeAthleteId, setActiveAthleteId } = useActiveAthlete();
  const accountLabel = useAccountLabel();
  const athleteOptions = useAthleteOptions();

  // Fahrplan 44 E1: auf der Planungsseite ist der Sport-Umschalter ein Filter
  // mit "Alle" (eigener Zustand), überall sonst der globale Umschalter.
  const onPlanning = useLocation().pathname.startsWith("/app/planning");

  const sports = useAthleteSports(activeAthleteId);
  const hasCycling = sports.includes("ride");

  const { canSee: canSeeEquipment } = useEquipmentAccess(activeAthleteId);

  const navItems: NavItem[] = [
    ...BASE_NAV_ITEMS,
    ...(canSeeEquipment ? [{ to: "/app/equipment", label: <EquipmentNavLabel athleteId={activeAthleteId} /> }] : []),
    ...(hasCycling ? [{ to: "/app/bikefit", label: "Bike-Fit" }] : []),
  ];

  return (
    <CookTimerProvider key={session?.user?.id ?? ""} userId={session?.user?.id ?? null}>
      <div>
        <header className="app-header">
          <nav className="app-header-nav">
            <EnvBadge />
            {navItems.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                style={({ isActive }) => ({
                  ...PILL_BUTTON_STYLE,
                  background: isActive ? "rgba(255,255,255,0.14)" : "transparent",
                  color: isActive ? "var(--ink)" : "var(--ink-3)",
                })}
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="app-header-toggles">
            <AthleteToggle
              athletes={athleteOptions}
              activeAthleteId={activeAthleteId}
              onChange={setActiveAthleteId}
            />
            <SportToggle athleteId={activeAthleteId} mode={onPlanning ? "planning-filter" : "global"} />
          </div>
          <div className="app-header-actions">
            {session ? (
              // Name + Dropdown (Einstellungen / Abmelden) statt separater
              // "Settings"-Pille — s. UserMenu.tsx.
              <UserMenu label={accountLabel} onSignOut={() => void signOut()} />
            ) : (
              <NavLink
                to="/app/login"
                style={({ isActive }) => ({
                  ...PILL_BUTTON_STYLE,
                  background: isActive ? "rgba(255,255,255,0.14)" : "var(--hair)",
                  color: "var(--ink)",
                })}
              >
                Anmelden
              </NavLink>
            )}
          </div>
        </header>
        <RunningTimersBar />
        <main>
          <Outlet />
        </main>
        <Footer />
      </div>
    </CookTimerProvider>
  );
}
