#!/usr/bin/env bash
# Startet jedes eigene Image einmal, bevor publish-images.yml etwas
# veröffentlicht (Issue #226: ein Image ohne ./wahoo.js ging live).
# Alle Werte sind Platzhalter, nichts spricht mit einem echten Dienst.
#
#   bash .github/scripts/smoke-images.sh                     alle bauen + prüfen
#   bash .github/scripts/smoke-images.sh <name> <image>      ein fertiges prüfen
set -uo pipefail
cd "$(dirname "$0")/../.."

CONTAINER="smoke-$$"
WAIT_SECONDS=20
remove() { docker rm -f "$CONTAINER" >/dev/null 2>&1; }
trap remove EXIT

fail() {
  echo "FEHLER $1: $2" >&2
  docker inspect "$CONTAINER" >/dev/null 2>&1 && docker logs "$CONTAINER" 2>&1 | tail -20 >&2
  exit 1
}

# Wartet, bis die Adresse im Container antwortet.
answers() {
  for _ in $(seq 1 "$WAIT_SECONDS"); do
    docker exec "$CONTAINER" wget -qO- "$1" >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}

check_frontend() {
  docker run -d --name "$CONTAINER" -e SUPABASE_URL=http://smoke.invalid \
    -e SUPABASE_ANON_KEY=smoke "$1" >/dev/null &&
    answers http://127.0.0.1:8080/config.json ||
    fail frontend "startet nicht oder antwortet nicht"
}

check_admin_api() {
  docker run -d --name "$CONTAINER" -e JWT_SECRET=smoke "$1" >/dev/null &&
    answers http://127.0.0.1:3001/admin/health ||
    fail admin-api "startet nicht oder /admin/health antwortet nicht"
}

# Der Sync-Loop läuft auch mit kaputtem Code weiter, darum ein Einzellauf ohne
# Netz: er muss bis zur Prüfung der Umgebungsvariablen kommen.
check_sync() {
  local output
  output=$(docker run --rm --name "$CONTAINER" --network none -e SYNC_ONESHOT=true "$1" 2>&1)
  if grep -qE "Cannot find|ERR_MODULE_NOT_FOUND|SyntaxError" <<<"$output" ||
    ! grep -q "Fehlende Umgebungsvariablen" <<<"$output"; then
    echo "$output" | tail -20 >&2
    fail sync "der Lauf startet nicht sauber"
  fi
}

# Ohne Datenbank prüfbar: dbmate läuft und die Migrationen sind im Image.
check_migrate() {
  docker run --rm --name "$CONTAINER" --entrypoint sh "$1" \
    -c 'ls /db/migrations/*.sql >/dev/null && dbmate --version' >/dev/null ||
    fail migrate "dbmate oder die Migrationen fehlen"
}

check() {
  case "$1" in
    frontend) check_frontend "$2" ;;
    sync) check_sync "$2" ;;
    migrate) check_migrate "$2" ;;
    admin-api) check_admin_api "$2" ;;
    *) echo "unbekanntes Image: $1" >&2 && exit 2 ;;
  esac
  remove
  echo "ok $1"
}

build() {
  local name=$1
  shift
  docker build -q -t "smoke-$name" "$@" >/dev/null || { echo "FEHLER $name: Build" >&2 && exit 1; }
}

if [ "$#" -eq 2 ]; then
  check "$1" "$2"
  exit 0
fi

build frontend ./app
build sync -f scripts/Dockerfile .
build migrate ./supabase
build admin-api -f admin-api/Dockerfile .

for name in frontend sync migrate admin-api; do
  check "$name" "smoke-$name"
done
