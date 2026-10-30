export type Environment = "dev" | "prod" | "demo" | "unknown";

interface SupabaseHostConfig {
  env: Environment;
  projectUrl: string;
  anonKey: string;
}

/** Von index.html synchron aus config.json befüllt (Docker-Entrypoint,
 *  Fahrplan 3 DKR1) — s. Kommentar dort. Fehlt außerhalb des Docker-Setups
 *  (GitHub Pages, Vite-Dev-Server) komplett. */
declare global {
  interface Window {
    __RUNTIME_CONFIG__?: {
      supabaseUrl?: string;
      supabaseAnonKey?: string;
      env?: "dev" | "prod" | "demo";
      imprint?: ImprintConfig;
    };
  }
}

/** Impressum-Angaben (Fahrplan 42, V3) aus IMPRINT_NAME/STREET/CITY/EMAIL.
 *  Nie im Repo — nur der Entrypoint schreibt sie in config.json. Alle Felder
 *  optional: fehlen sie, zeigt die Seite "Angaben fehlen". */
export interface ImprintConfig {
  name?: string;
  street?: string;
  city?: string;
  email?: string;
}

/** Roh-Angaben für das Impressum; `undefined`, wenn config.json sie nicht
 *  enthält (Dev-Server, alter Container). Die Prüfung macht core/imprint.js. */
export function getImprintConfig(): ImprintConfig | undefined {
  return window.__RUNTIME_CONFIG__?.imprint;
}

const SUPABASE_CONFIG: Record<string, SupabaseHostConfig> = {
  localhost: {
    env: "dev",
    projectUrl: "https://wxkuwhzpsbkmbhaqrurv.supabase.co",
    anonKey:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Ind4a3V3aHpwc2JrbWJoYXFydXJ2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQwNDg4NDQsImV4cCI6MjA5OTYyNDg0NH0.l3PuErI7TJr7IRBYE4wSAUH0ZHiDS2sLWehdHOlXk1Q",
  },
  "stuhlsen.github.io": {
    env: "prod",
    projectUrl: "https://hznvnkoglomzzjeeheit.supabase.co",
    anonKey:
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh6bnZua29nbG9tenpqZWVoZWl0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODU0ODc5OTUsImV4cCI6MjEwMTA2Mzk5NX0.EmkPYDM4kVFWletJAzRzNClbqrQA1Y0DeTO3ORz4mCA",
  },
};

/** Nur http(s) auf localhost/127.0.0.1 (Port beliebig) — dieselbe Regel
 *  wie die Ziel-Sperre der Demo-Skripte (`scripts/demo/lib/guards.js`). */
function isLocalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    return (
      (u.protocol === "http:" || u.protocol === "https:") &&
      !u.username &&
      (u.hostname === "localhost" || u.hostname === "127.0.0.1")
    );
  } catch {
    return false;
  }
}

/** Liest den SUPABASE_CONFIG-Eintrag für den aktuellen Hostname (roh, ohne
 *  Vollständigkeitsprüfung) — von getConfig() und getEnvironment() geteilt,
 *  damit die Host/Port-Auflösung nur an einer Stelle steht.
 *  window.__RUNTIME_CONFIG__ hat Vorrang vor der Hostname-Tabelle: sonst
 *  würde der Docker-Container auf localhost immer den dort fest
 *  eingetragenen dev-Eintrag treffen, egal was config.json sagt.
 *  env-Auflösung bewusst dreistufig, nicht auf "alles außer prod ist dev"
 *  verkürzt: fehlt env (der normale DKR1-Fall, dev-only), gilt dev; ist es
 *  exakt "prod", gilt prod; jeder andere Wert (Tippfehler wie "production"
 *  in einem künftigen docker-compose.prod.yml, DKR4) gilt als "unknown" statt
 *  stillschweigend als "dev" durchzugehen — sonst würde ein Tippfehler eine
 *  echte Prod-Instanz mit dem entwarnenden dev-Badge zeigen. */
function resolveEntry(): SupabaseHostConfig | null {
  const runtime = window.__RUNTIME_CONFIG__;
  // Demo (Fahrplan 31, V5): NUR ein ausdrückliches env "demo" ergibt Demo
  // (Q17) — weder Hostname noch Port noch ein fehlendes env. Fehlen URL
  // oder Key, oder zeigt die URL nicht auf localhost, bleibt die Config
  // leer (getConfig() → null, kein Supabase-Client). Bewusst KEIN Rückfall
  // auf die Hostname-Tabelle: deren localhost-Zeile ist dashboard-dev mit
  // echten Daten (Regel Nr. 1).
  if (runtime?.env === "demo") {
    const url = runtime.supabaseUrl ?? "";
    const key = runtime.supabaseAnonKey ?? "";
    const ok = isLocalUrl(url) && !!key;
    return { env: "demo", projectUrl: ok ? url : "", anonKey: ok ? key : "" };
  }
  // Zweiter Riegel: der Vite-Dev-Server im Modus "demo" (`npm run dev`)
  // schreibt die Demo-Config selbst in index.html (vite.config.ts). Fehlt
  // sie trotzdem, gibt es auch hier keinen Rückfall auf dashboard-dev.
  if (import.meta.env.MODE === "demo") {
    return { env: "unknown", projectUrl: "", anonKey: "" };
  }
  if (runtime?.supabaseUrl && runtime?.supabaseAnonKey) {
    const env: Environment =
      runtime.env === "prod" ? "prod" : !runtime.env || runtime.env === "dev" ? "dev" : "unknown";
    return { env, projectUrl: runtime.supabaseUrl, anonKey: runtime.supabaseAnonKey };
  }

  const host = window.location.hostname;
  const port = window.location.port ? `:${window.location.port}` : "";
  const fullHost = port ? `${host}${port}` : host;
  return SUPABASE_CONFIG[fullHost] || SUPABASE_CONFIG[host] || null;
}

/** Liefert die Supabase-Config für den aktuellen Hostname, oder null wenn
 *  der Host unbekannt ist oder die Config (noch) leere Platzhalter hat. */
export function getConfig(): SupabaseHostConfig | null {
  const cfg = resolveEntry();
  if (!cfg || !cfg.projectUrl || !cfg.anonKey) return null;
  return cfg;
}

/** Umgebungs-Label für die Header-Markierung — bewusst UNABHÄNGIG von
 *  projectUrl/anonKey (anders als getConfig()). 'unknown' für einen nicht
 *  gelisteten Host (z.B. eine Preview-URL). */
export function getEnvironment(): Environment {
  return resolveEntry()?.env ?? "unknown";
}
