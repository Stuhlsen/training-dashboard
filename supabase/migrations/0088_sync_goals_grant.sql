-- migrate:up

-- ============================================================
-- Dashboard — Migration 0088: service_role darf goals lesen (Issue #264)
--
-- Seit #181 liest der Sync das FTP-Ziel aus public.goals. Selbst-gehostet
-- hat service_role keine Standardrechte (s. 0023), jeder Lauf endete mit 403
-- und das Ziel fehlte in den Daten. Nur lesen, der Sync schreibt dort nicht.
-- ============================================================

grant select on public.goals to service_role;

-- migrate:down

revoke select on public.goals from service_role;
