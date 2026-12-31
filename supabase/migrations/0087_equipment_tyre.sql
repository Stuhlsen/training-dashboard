-- migrate:up

-- ============================================================
-- Dashboard — Migration 0087: Reifenart und Breite (Fahrplan 37)
--
-- Damit das 3D-Rad weiß, ob Straßen- oder Gravelreifen drauf sind.
-- Beides freiwillig; nur an den zwei Reifen-Teilen erlaubt.
-- Zugriff wie bei equipment (0086): nur Athlet selbst + Admin.
-- equipment_public bleibt unverändert.
-- ============================================================

alter table public.equipment
  add column tire_kind text
    constraint equipment_tire_kind_check check (tire_kind in ('road', 'gravel')),
  add column tire_width_mm smallint
    constraint equipment_tire_width_check check (tire_width_mm between 18 and 70),
  -- coalesce: part_type ist bei Rädern null, der Check ließe sonst alles durch
  add constraint equipment_tire_fields
    check (coalesce(part_type in ('tire_front', 'tire_rear'), false)
           or (tire_kind is null and tire_width_mm is null));

-- migrate:down

alter table public.equipment
  drop constraint equipment_tire_fields,
  drop column tire_kind,
  drop column tire_width_mm;
