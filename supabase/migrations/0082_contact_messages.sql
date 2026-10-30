-- migrate:up

-- ============================================================
-- Migration 0082: Öffentliches Kontaktformular (Fahrplan 42, E4b).
-- Zweiter schneller Kontaktweg fürs Impressum (§ 5 DDG). Die Nachricht geht
-- an den Betreiber, NICHT auf die Feedback-Pinnwand.
--
-- Sicherheitsmodell (Default Deny, Muster waitlist 0054/0055):
--   - RLS an. anon/authenticated dürfen NUR einfügen, und nur die Spalten
--     name/email/topic/message (id und created_at setzt die Datenbank).
--     topic = gewähltes Thema, damit beim Auswerten klar ist, worum es geht.
--   - Lesen und Löschen: nur Admin (is_admin()) über authenticated. Kein
--     anon-SELECT/UPDATE/DELETE, niemand darf ändern.
--   - Längen per check-Constraint (spiegeln app/src/core/contact.js).
--
-- Missbrauchsschutz ohne Tracking (kein Captcha, keine IP-Speicherung):
--   BEFORE-INSERT-Trigger contact_messages_guard()
--     - höchstens 10 Nachrichten pro Stunde insgesamt (Flut-Bremse)
--     - höchstens 3 Nachrichten pro 24 h je E-Mail-Adresse
--     Beide Grenzen lösen den Fehler "contact_rate_limit" aus. Das globale
--     Limit kann bei einer Flut auch echte Absender aussperren; das ist der
--     Preis dafür, dass keine IP oder Kennung gespeichert wird.
--   Honeypot-Feld: nur im Formular (App), kein Datenbank-Teil.
--
-- Aufbewahrung: Nachrichten werden nach 90 Tagen gelöscht. Der Trigger
-- räumt bei jedem neuen Eintrag ältere Zeilen weg; Admin kann jederzeit
-- einzeln löschen.
-- ============================================================

create table public.contact_messages (
  id          uuid primary key default gen_random_uuid(),
  name        text check (name is null or char_length(name) <= 80),
  topic       text not null default 'sonstiges'
                check (topic in ('frage','fehler','idee','datenschutz','sonstiges')),
  email       text not null check (char_length(email) <= 254
                and email ~* '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+[.][A-Za-z]{2,}$'),
  message     text not null check (char_length(btrim(message)) >= 10
                and char_length(message) <= 2000),
  created_at  timestamptz not null default now()
);

create index contact_messages_created_at_idx on public.contact_messages (created_at desc);
create index contact_messages_email_lower_idx on public.contact_messages (lower(email), created_at desc);

alter table public.contact_messages enable row level security;

create policy "contact_messages: anon und authenticated dürfen einfügen"
  on public.contact_messages for insert to anon, authenticated
  with check (true);

create policy "contact_messages: Admin liest"
  on public.contact_messages for select to authenticated
  using (public.is_admin());

create policy "contact_messages: Admin löscht"
  on public.contact_messages for delete to authenticated
  using (public.is_admin());

-- Zuerst alles entziehen (Default-Privilegien des Stacks), dann genau vergeben.
revoke all on public.contact_messages from anon, authenticated;
grant insert (name, email, topic, message) on public.contact_messages to anon, authenticated;
grant select, delete on public.contact_messages to authenticated;
-- service_role umgeht RLS, braucht aber die Tabellenrechte (Muster 0024/0054),
-- z. B. für eine spätere Löschung im Sync.
grant select, delete on public.contact_messages to service_role;

create or replace function public.contact_messages_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  -- Aufbewahrungsfrist: 90 Tage.
  delete from public.contact_messages where created_at < now() - interval '90 days';

  if (select count(*) from public.contact_messages
       where created_at > now() - interval '1 hour') >= 10 then
    raise exception 'contact_rate_limit' using errcode = 'P0001';
  end if;

  if (select count(*) from public.contact_messages
       where lower(email) = lower(new.email)
         and created_at > now() - interval '24 hours') >= 3 then
    raise exception 'contact_rate_limit' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

revoke all on function public.contact_messages_guard() from public, anon, authenticated;

create trigger contact_messages_guard
  before insert on public.contact_messages
  for each row execute function public.contact_messages_guard();

-- migrate:down
-- Bewusst leer: dieses Projekt rollt Migrationen nie automatisiert zurueck
-- (s. AGENTS.md, Migrations-Workflow). dbmate verlangt den Marker trotzdem.
