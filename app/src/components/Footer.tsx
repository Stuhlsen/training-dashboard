import { fmtDateFull } from "../core/format.js";
import { useAthleteConfig } from "../api/hooks/useAthleteConfig";
// api/ direkt statt über hooks/-Orchestrierung: schmale, bewusste Ausnahme
// wie `config`/`auth` (AGENTS.md-Abhängigkeitstabelle) — useActiveAthlete
// ist ein reiner localStorage-Hook ohne I/O, kein Unterschied zur
// auth-Ausnahme in EnvBadge.tsx/Layout.tsx/ProtectedRoute.tsx.
import { useActiveAthlete } from "../api/hooks/useActiveAthlete";
import { LegalLinks } from "../features/legal/LegalLinks";

/** App-Version + Build-Datum + Datenquelle des aktiven Athleten unten auf
 *  jeder Seite (Issue #6, Datenquelle ergänzt per Review-Kommentar
 *  23.08.2026 — saß vorher in der Hero-Kopfzeile, dort ohne erkennbaren
 *  Athletenbezug; hier neben dem global sichtbaren Athleten-Toggle in der
 *  Menüleiste ist die Zuordnung "wessen Daten, woher" eindeutig). Werte
 *  kommen von `vite.config.ts::define` (`__APP_VERSION__`/`__BUILD_DATE__`),
 *  zur Build-Zeit fest eingesetzt — kein Laufzeit-Fetch nötig. */
export function Footer() {
  const { activeAthleteId } = useActiveAthlete();
  const athleteCfg = useAthleteConfig(activeAthleteId);
  const sources = (athleteCfg?.dataSources ?? []).join(" + ");

  return (
    <footer
      style={{
        padding: "20px clamp(20px,3vw,48px) 32px",
        textAlign: "center",
        fontFamily: "var(--font-mono)",
        fontSize: ".72rem",
        color: "var(--ink-3)",
      }}
    >
      {/* Leichte Glas-Kachel hinter dem Text: der Footer liegt direkt über dem
          Hintergrundfoto, dort reichte die Textfarbe allein nicht für Kontrast. */}
      <span
        style={{
          display: "inline-block",
          maxWidth: "100%",
          padding: "8px 16px",
          borderRadius: "var(--radius)",
          border: "1px solid var(--hair)",
          background: "var(--glass)",
          backdropFilter: "blur(10px)",
        }}
      >
        {athleteCfg?.name}
        {sources ? ` · ${sources}` : ""} · {__APP_VERSION__} · gebaut am {fmtDateFull(__BUILD_DATE__.slice(0, 10))}
        <br />
        {/* Pflichtangaben: Open-Meteo-Daten stehen unter CC BY 4.0 (Quelle +
            Lizenz nennen), die Hintergrundbilder sind KI-generiert (EU AI Act
            Art. 50). */}
        Wetterdaten:{" "}
        <a href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>
          Open-Meteo.com
        </a>{" "}
        (
        <a
          href="https://creativecommons.org/licenses/by/4.0/"
          target="_blank"
          rel="noopener noreferrer"
          style={{ color: "inherit" }}
        >
          CC BY 4.0
        </a>
        ) · Hintergrundbilder: KI-generiert
        <br />
        <LegalLinks />
      </span>
    </footer>
  );
}
