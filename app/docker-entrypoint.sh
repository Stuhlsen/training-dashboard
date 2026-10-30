#!/bin/sh
set -e

# Fail fast statt leise leeres config.json zu schreiben: sonst faellt die App
# unbemerkt auf die hart eingetragene dev-Hostname-Tabelle zurueck (config.ts
# verwirft leere Werte), und ein fehlendes .env sieht dann aus wie ein
# funktionierender Container.
if [ -z "$SUPABASE_URL" ] || [ -z "$SUPABASE_ANON_KEY" ]; then
  echo "docker-entrypoint: SUPABASE_URL/SUPABASE_ANON_KEY nicht gesetzt — .env pruefen" >&2
  exit 1
fi

# Impressum (Fahrplan 42, V3): anders als oben KEIN Abbruch — Demo/Dev starten
# ohne. Die Seite zeigt dann sichtbar "Angaben fehlen" (core/imprint.js).
if [ -z "$IMPRINT_NAME" ] || [ -z "$IMPRINT_STREET" ] || [ -z "$IMPRINT_CITY" ] || [ -z "$IMPRINT_EMAIL" ]; then
  echo "docker-entrypoint: WARNUNG IMPRINT_NAME/STREET/CITY/EMAIL nicht vollstaendig gesetzt — das Impressum zeigt 'Angaben fehlen'" >&2
fi

# Werte fuer JSON escapen: Backslash und Anfuehrungszeichen, sonst bricht ein
# Name wie O"Brien das config.json.
json_escape() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

# RUNTIME_ENV bewusst ohne Shell-seitigen Default: der einzige Default
# ("fehlt env -> dev") lebt in config.ts::resolveEntry(), nicht hier UND dort.
cat > /usr/share/nginx/html/config.json <<EOF
{
  "supabaseUrl": "${SUPABASE_URL}",
  "supabaseAnonKey": "${SUPABASE_ANON_KEY}",
  "env": "${RUNTIME_ENV}",
  "imprint": {
    "name": "$(json_escape "$IMPRINT_NAME")",
    "street": "$(json_escape "$IMPRINT_STREET")",
    "city": "$(json_escape "$IMPRINT_CITY")",
    "email": "$(json_escape "$IMPRINT_EMAIL")"
  }
}
EOF
