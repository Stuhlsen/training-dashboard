-- migrate:up

-- ============================================================
-- Dashboard — Migration 0086: bikes -> equipment + Teile-Liste,
--             Intervalle, Servicebuch, Fahrt-Zuordnung
--             (Fahrplan 35 E1, Verträge V1 + V1b)
-- Einspielen: dashboard-dev bzw. Demo-Stack zuerst, danach apps01
--             (Migrationen gehen mit dem Release selbst raus).
--
-- Die Tabelle wird UMBENANNT, nicht neu angelegt: IDs, Zeilen und der
-- Fremdschlüssel aus bikefit_fittings (0048) bleiben erhalten.
--
-- ZUGRIFF (N3): alle fünf Ausrüstungs-Tabellen nur Athlet selbst + Admin.
-- Der Coach verliert damit sein Recht auf die Räder aus 0047/0051. Nach
-- außen gibt es nur equipment_public (Räder, ohne Notizen und Setup).
-- part_catalog ist die gemeinsame Teile-Liste: alle Eingeloggten lesen,
-- nur Admins schreiben.
--
-- PLATZHALTER (V1b): ein Teil mit catalog_id = null und eigener
-- Marke/Modell. Kommt das Teil später in part_catalog, wird nur
-- catalog_id gesetzt — Zeile, km, Intervalle und Servicebuch bleiben.
--
-- VERWEISE: immer über (id, profile_id) — eine Zeile kann so nie auf
-- eine Zeile eines anderen Profils zeigen.
-- ============================================================

-- 1. Gemeinsame Teile-Liste -----------------------------------

create table public.part_catalog (
  id uuid primary key default gen_random_uuid(),
  part_type text not null,
  brand text not null check (btrim(brand) <> ''),
  model text not null check (btrim(model) <> ''),
  variant text not null default '',          -- Größe/Ausführung, z. B. "40-622"
  specs jsonb not null default '{}'::jsonb   -- Maße fürs 3D-Rad, z. B. {"width_mm": 40}
    check (jsonb_typeof(specs) = 'object'),
  model_key text,                            -- eigene 3D-Form; null = Standardform
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, part_type)
);
create unique index part_catalog_unique_part
  on public.part_catalog (part_type, lower(brand), lower(model), lower(variant));
create trigger part_catalog_set_updated_at
  before update on public.part_catalog
  for each row execute function public.set_updated_at();

-- 2. bikes -> equipment ---------------------------------------

drop view if exists public.bikes_public;

alter table public.bikes rename to equipment;
alter table public.equipment rename constraint bikes_pkey to equipment_pkey;
alter table public.equipment
  rename constraint bikes_profile_id_fkey to equipment_profile_id_fkey;
alter table public.equipment
  rename constraint bikes_bike_type_check to equipment_bike_type_check;
alter table public.equipment
  rename constraint bikes_crank_length_mm_check to equipment_crank_length_mm_check;
alter trigger bikes_set_updated_at on public.equipment rename to equipment_set_updated_at;

alter table public.equipment
  alter column bike_type drop not null,
  add column kind text not null default 'bike'
    constraint equipment_kind_check
    check (kind in ('bike', 'smart_bike', 'trainer', 'part', 'shoe')),
  add column parent_id uuid,
  add column brand text,
  add column model text,
  add column variant text,
  add column catalog_id uuid,
  add column chain_care text check (chain_care in ('wax', 'oil')),
  add column tire_setup text check (tire_setup in ('tubeless', 'tube')),
  add column shifting text check (shifting in ('mechanical', 'electronic')),
  add column is_default boolean not null default false,
  add column trainer_type text check (trainer_type in ('direct_drive', 'wheel_on')),
  add column mounted_bike_id uuid,
  add column part_type text,
  add column installed_at date,
  add column start_km numeric not null default 0,
  add column shoe_category text
    check (shoe_category in ('alltag', 'tempo', 'wettkampf', 'trail')),
  add column active_from date,
  add column retired_at date,
  add constraint equipment_id_profile_key unique (id, profile_id),
  add constraint equipment_parent_fkey
    foreign key (parent_id, profile_id)
    references public.equipment (id, profile_id) on delete set null (parent_id),
  add constraint equipment_mounted_bike_fkey
    foreign key (mounted_bike_id, profile_id)
    references public.equipment (id, profile_id) on delete set null (mounted_bike_id),
  -- über part_type: ein Sattel kann nie auf einen Reifen-Eintrag zeigen
  add constraint equipment_catalog_fkey
    foreign key (catalog_id, part_type)
    references public.part_catalog (id, part_type) on delete set null (catalog_id),
  add constraint equipment_part_type_only_part
    check ((kind = 'part') = (part_type is not null)),
  add constraint equipment_part_fields
    check (kind = 'part' or (parent_id is null and catalog_id is null)),
  -- bike_type ist nur noch bei Rädern Pflicht (bisher: not null)
  add constraint equipment_bike_needs_type
    check (kind <> 'bike' or bike_type is not null),
  add constraint equipment_bike_fields
    check (kind = 'bike' or (bike_type is null and tire_setup is null)),
  add constraint equipment_drive_fields
    check (kind in ('bike', 'smart_bike')
           or (crank_length_mm is null and chain_care is null and shifting is null)),
  add constraint equipment_trainer_fields
    check (kind = 'trainer' or (trainer_type is null and mounted_bike_id is null)),
  add constraint equipment_shoe_fields
    check (kind = 'shoe' or (shoe_category is null and active_from is null));

-- Bestand: wer genau ein Rad hat, bekommt es als Standardrad. Der Trigger
-- würde sonst updated_at aller betroffenen Räder verändern.
alter table public.equipment disable trigger equipment_set_updated_at;
update public.equipment e
   set is_default = true
 where (select count(*) from public.equipment o where o.profile_id = e.profile_id) = 1;
alter table public.equipment enable trigger equipment_set_updated_at;

create unique index equipment_one_default_bike
  on public.equipment (profile_id) where is_default and kind = 'bike';
create unique index equipment_one_default_indoor
  on public.equipment (profile_id) where is_default and kind in ('trainer', 'smart_bike');
create index equipment_profile_idx on public.equipment (profile_id);
create index equipment_parent_idx on public.equipment (parent_id) where parent_id is not null;
create index equipment_catalog_idx on public.equipment (catalog_id) where catalog_id is not null;

-- 3. Wartungsintervalle ---------------------------------------

create table public.equipment_intervals (
  id uuid primary key default gen_random_uuid(),
  equipment_id uuid not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  task text not null,
  task_label text,
  basis text not null check (basis in ('km', 'days', 'hours')),
  value numeric not null check (value > 0),
  postponed_until date,
  postponed_extra_km numeric,
  postponed_at timestamptz,
  source text not null default 'default' check (source in ('default', 'custom')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, profile_id),
  foreign key (equipment_id, profile_id)
    references public.equipment (id, profile_id) on delete cascade
);
create index equipment_intervals_equipment_idx on public.equipment_intervals (equipment_id);
create index equipment_intervals_profile_idx on public.equipment_intervals (profile_id);
create trigger equipment_intervals_set_updated_at
  before update on public.equipment_intervals
  for each row execute function public.set_updated_at();

-- 4. Servicebuch: ein Vorgang + seine Positionen --------------

create table public.equipment_service_log (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  bike_id uuid,
  serviced_on date not null,
  odometer_km numeric,
  entry_kind text not null check (entry_kind in ('care', 'swap', 'workshop')),
  workshop_name text,
  cost_cents integer check (cost_cents >= 0),
  note text,
  origin text not null default 'self' check (origin in ('self', 'workshop')),
  voided_at timestamptz,
  created_at timestamptz not null default now(),
  unique (id, profile_id),
  foreign key (bike_id, profile_id)
    references public.equipment (id, profile_id) on delete set null (bike_id)
);
create index equipment_service_log_profile_idx
  on public.equipment_service_log (profile_id, serviced_on);

create table public.equipment_service_items (
  id uuid primary key default gen_random_uuid(),
  log_id uuid not null,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  equipment_id uuid,
  task text not null,
  resets_interval_id uuid,
  removed_to text check (removed_to in ('stock', 'archive')),
  installed_id uuid,
  constraint equipment_service_items_swap_fields
    check (task = 'replace' or (removed_to is null and installed_id is null)),
  foreign key (log_id, profile_id)
    references public.equipment_service_log (id, profile_id) on delete cascade,
  foreign key (equipment_id, profile_id)
    references public.equipment (id, profile_id) on delete set null (equipment_id),
  foreign key (resets_interval_id, profile_id)
    references public.equipment_intervals (id, profile_id)
    on delete set null (resets_interval_id),
  foreign key (installed_id, profile_id)
    references public.equipment (id, profile_id) on delete set null (installed_id)
);
create index equipment_service_items_log_idx on public.equipment_service_items (log_id);
create index equipment_service_items_profile_idx on public.equipment_service_items (profile_id);

-- 5. Abweichendes Gerät je Fahrt ------------------------------

create table public.ride_equipment (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  ride_key text not null,
  equipment_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, ride_key),
  foreign key (equipment_id, profile_id)
    references public.equipment (id, profile_id) on delete cascade
);
create index ride_equipment_equipment_idx on public.ride_equipment (equipment_id);

-- 6. RLS ------------------------------------------------------

drop policy if exists "bikes_select_owner_coach_admin" on public.equipment;
drop policy if exists "bikes_insert_authorized" on public.equipment;
drop policy if exists "bikes_update_authorized" on public.equipment;
drop policy if exists "bikes_delete_authorized" on public.equipment;

alter table public.equipment enable row level security;
alter table public.equipment_intervals enable row level security;
alter table public.equipment_service_log enable row level security;
alter table public.equipment_service_items enable row level security;
alter table public.ride_equipment enable row level security;
alter table public.part_catalog enable row level security;

create policy "equipment_owner_admin" on public.equipment
  for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
create policy "equipment_intervals_owner_admin" on public.equipment_intervals
  for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
create policy "equipment_service_log_owner_admin" on public.equipment_service_log
  for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
create policy "equipment_service_items_owner_admin" on public.equipment_service_items
  for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());
create policy "ride_equipment_owner_admin" on public.ride_equipment
  for all to authenticated
  using (profile_id = auth.uid() or public.is_admin())
  with check (profile_id = auth.uid() or public.is_admin());

create policy "part_catalog_select_authenticated" on public.part_catalog
  for select to authenticated
  using (true);
create policy "part_catalog_write_admin" on public.part_catalog
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- 7. Öffentliche Sicht (ersetzt bikes_public) -----------------
-- security_invoker = off wie 0067: läuft bewusst an der RLS vorbei, zeigt
-- darum nur Räder und nur diese sieben Spalten.

create view public.equipment_public
with (security_invoker = off) as
  select id, profile_id, name, bike_type, crank_length_mm, created_at, updated_at
    from public.equipment
   where kind = 'bike';

-- 8. Rechte ---------------------------------------------------
-- Erst alles entziehen: Standardrechte (supabase.co) gäben sonst auch
-- Schreibrecht auf die Sicht, und die läuft an der RLS vorbei.

revoke all on
  public.equipment,
  public.equipment_intervals,
  public.equipment_service_log,
  public.equipment_service_items,
  public.ride_equipment,
  public.part_catalog,
  public.equipment_public
from public, anon, authenticated;

grant select, insert, update, delete on
  public.equipment,
  public.equipment_intervals,
  public.equipment_service_log,
  public.equipment_service_items,
  public.ride_equipment,
  public.part_catalog
to authenticated, service_role;

grant select on public.equipment_public to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- PRÜFLISTE nach dem Einspielen (dev, dann apps01):
--   select kind, count(*), count(*) filter (where is_default)
--     from public.equipment group by kind;
--   -> Zahl der Zeilen = Zahl der Räder vorher
--   select policyname from pg_policies where tablename = 'equipment';
--   -> nur equipment_owner_admin
--   select count(*) from public.bikefit_fittings f
--     join public.equipment e on e.id = f.bike_id;
--   -> = select count(*) from public.bikefit_fittings
-- ============================================================

-- migrate:down
-- Bewusst leer: dieses Projekt rollt Migrationen nie automatisiert zurueck
-- (s. AGENTS.md, Migrations-Workflow). dbmate verlangt den Marker trotzdem.
