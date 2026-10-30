-- migrate:up

-- ============================================================
-- Migration 0083: Thema beim Feedback (Pinnwand-Formular in den Einstellungen).
-- Wer Feedback schickt, wählt ein Thema, damit beim Auswerten und Freigeben
-- sofort klar ist, worum es geht (analog contact_messages.topic, 0082).
--
-- Bestehende Zeilen bekommen 'sonstiges'. Datenschutz-/Löschanfragen gehören
-- ins nicht-öffentliche Kontaktformular, nicht auf die öffentliche Pinnwand —
-- deshalb gibt es hier kein Thema 'datenschutz'.
-- Rechte unverändert: feedback hat Tabellen-Grants (0002), die neue Spalte
-- ist damit ohne weiteres Grant beschreibbar; ohne Angabe gilt der Default.
-- ============================================================

alter table public.feedback
  add column topic text not null default 'sonstiges'
    check (topic in ('frage','fehler','idee','sonstiges'));

-- migrate:down
-- Bewusst leer: dieses Projekt rollt Migrationen nie automatisiert zurueck
-- (s. AGENTS.md, Migrations-Workflow). dbmate verlangt den Marker trotzdem.
