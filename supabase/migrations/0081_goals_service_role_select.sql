-- migrate:up

-- Fahrplan 42 E2: Der Grant-Check (scripts/ci/check-db-grants.js) hat gezeigt,
-- dass service_role auf public.goals kein SELECT hat (0002 vergibt nur an
-- anon/authenticated). scripts/lib/goals.js liest das FTP-Ziel mit dem
-- service_role-Key; ohne Recht lieferte der Read still null und die Kachel
-- fiel auf den config.ts-Wert zurück. Nur Lesen, der Sync schreibt nie in goals.
grant select on public.goals to service_role;

-- migrate:down
-- Bewusst leer: dieses Projekt rollt Migrationen nie automatisiert zurueck
