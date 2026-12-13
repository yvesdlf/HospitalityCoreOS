-- ---------------------------------------------------------------------------
-- HAC-001: monitoring points, adopted from the country's limits
-- ---------------------------------------------------------------------------
-- The sheets (0039) carry limits on their fields, but nothing says which
-- chiller, freezer or hot cabinet a venue has, what each one's limit is, or
-- where that limit came from. The spec: a starter template of points, editable,
-- with limits per country.
--
--   haccp_limit_templates  reference rows, per country and kind of point:
--                          the default limit and the instrument or guidance
--                          it comes from. Read by anybody signed in, written
--                          only by migrations.
--   haccp_points           the venue's own: a named point, its kind, its
--                          limits, and the register entry (assets, 0050) it
--                          monitors. The equipment register is the
--                          maintenance one: two registers of the same
--                          fridges would disagree within a month
--                          (DECISIONS.md).
--   adopt_haccp_limit_template(org, country)
--                          one point per kind the venue does not have yet,
--                          from that country's template (the venue's own
--                          country if not given, EU where there is no
--                          template for it). Never overwrites a point.
--
-- The figures, and why they differ:
--   EU  852/2004 sets no temperatures; it requires the operator to set them
--       in their HACCP plan. The defaults are the common ones in national
--       guidance: chill 5 °C, frozen -18 °C (Directive 89/108/EEC for
--       quick-frozen food), hot holding 63 °C, cook and reheat to 75 °C core.
--   GB  SI 2013/2996 Sch 4 (England; the Welsh, Scottish and NI regulations
--       match): chill at or below 8 °C, hot holding at or above 63 °C. The FSA
--       recommends 5 °C for fridges; the template carries the legal limit and
--       says so, and a venue whose plan is tighter tightens it.
--   US  FDA Food Code 3-501.16: cold holding 41 °F (5 °C), hot holding 135 °F
--       (57 °C); 3-401.11 poultry 165 °F (74 °C); 3-403.11 reheat for hot
--       holding 165 °F (74 °C). Freezer 0 °F (-18 °C) is guidance; the Code
--       asks that frozen food stay frozen.
-- A template is a starting point that a person confirms, not a legal
-- opinion; the screen says so.
-- ---------------------------------------------------------------------------

create type public.haccp_point_kind as enum ('CHILLER', 'FREEZER', 'HOT_HOLDING', 'COOKING', 'REHEATING');

create table public.haccp_limit_templates (
  country_code  text not null,
  kind          public.haccp_point_kind not null,
  label         text not null,
  min_c         numeric(5,1),
  max_c         numeric(5,1),
  source        text not null check (btrim(source) <> ''),
  primary key (country_code, kind)
);
alter table public.haccp_limit_templates enable row level security;
revoke all on public.haccp_limit_templates from anon, authenticated;
grant select on public.haccp_limit_templates to authenticated;
create policy haccp_limit_templates_read on public.haccp_limit_templates
  for select to authenticated using (true);

insert into public.haccp_limit_templates (country_code, kind, label, min_c, max_c, source) values
  ('EU', 'CHILLER',     'Chiller',            null,  5, '852/2004 sets no figure; 5 °C is the common national guidance.'),
  ('EU', 'FREEZER',     'Freezer',            null, -18, 'Directive 89/108/EEC (quick-frozen food at -18 °C or colder).'),
  ('EU', 'HOT_HOLDING', 'Hot holding',          63, null, '852/2004 sets no figure; 63 °C is the common national guidance.'),
  ('EU', 'COOKING',     'Cooking (core)',       75, null, '852/2004 sets no figure; 75 °C core is the common national guidance.'),
  ('EU', 'REHEATING',   'Reheating (core)',     75, null, '852/2004 sets no figure; 75 °C core is the common national guidance.'),
  ('GB', 'CHILLER',     'Chiller',            null,  8, 'SI 2013/2996 Sch 4: legal limit 8 °C. The FSA recommends 5 °C.'),
  ('GB', 'FREEZER',     'Freezer',            null, -18, 'FSA guidance: -18 °C or colder.'),
  ('GB', 'HOT_HOLDING', 'Hot holding',          63, null, 'SI 2013/2996 Sch 4: at or above 63 °C.'),
  ('GB', 'COOKING',     'Cooking (core)',       75, null, 'FSA guidance: 75 °C core, or an equivalent time and temperature.'),
  ('GB', 'REHEATING',   'Reheating (core)',     75, null, 'FSA guidance (England): 75 °C. Scotland requires 82 °C.'),
  ('US', 'CHILLER',     'Cold holding',       null,  5, 'FDA Food Code 3-501.16: 41 °F (5 °C) or below.'),
  ('US', 'FREEZER',     'Freezer',            null, -18, 'Guidance: 0 °F (-18 °C). The Food Code asks that frozen food stay frozen.'),
  ('US', 'HOT_HOLDING', 'Hot holding',          57, null, 'FDA Food Code 3-501.16: 135 °F (57 °C) or above.'),
  ('US', 'COOKING',     'Cooking (poultry)',    74, null, 'FDA Food Code 3-401.11: 165 °F (74 °C) for poultry; other foods lower.'),
  ('US', 'REHEATING',   'Reheating for holding', 74, null, 'FDA Food Code 3-403.11: 165 °F (74 °C) for 15 seconds.');

-- ── the venue's points ──────────────────────────────────────────────────────

create table public.haccp_points (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations(id) on delete cascade,
  business_unit_id  uuid references public.business_units(id) on delete set null,
  name              text not null check (btrim(name) <> ''),
  kind              public.haccp_point_kind not null,
  min_c             numeric(5,1),
  max_c             numeric(5,1),
  asset_id          uuid references public.assets(id) on delete set null,
  location          text,
  -- Which country's template it was adopted from; null for one added by hand.
  template_country  text,
  active            boolean not null default true,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint haccp_points_has_a_limit check (min_c is not null or max_c is not null),
  constraint haccp_points_limits_in_order check (min_c is null or max_c is null or min_c < max_c)
);
create index on public.haccp_points (org_id);

alter table public.haccp_points enable row level security;
revoke all on public.haccp_points from anon;
grant select, insert, update, delete on public.haccp_points to authenticated;
create trigger haccp_points_set_org before insert on public.haccp_points
  for each row execute function public.set_org_id();
create trigger haccp_points_section_guard before insert or update or delete on public.haccp_points
  for each row execute function public.require_section_write('HYGIENE');
create policy haccp_points_read on public.haccp_points for select to authenticated
  using (public.can_read_section('HYGIENE', org_id, business_unit_id));
create policy haccp_points_insert on public.haccp_points for insert to authenticated
  with check (public.auth_can_write(org_id));
create policy haccp_points_update on public.haccp_points for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
create policy haccp_points_delete on public.haccp_points for delete to authenticated
  using (public.auth_can_write(org_id));
insert into public.section_read_rules (table_name, section_code)
values ('haccp_points', 'HYGIENE')
on conflict (table_name) do update set section_code = 'HYGIENE', shared_because = null;

create or replace function public.haccp_point_checks()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if new.asset_id is not null
     and not exists (select 1 from public.assets a where a.id = new.asset_id and a.org_id = new.org_id) then
    raise exception 'That equipment belongs to another venue.' using errcode = 'foreign_key_violation';
  end if;
  new.updated_at := now();
  return new;
end $$;
revoke all on function public.haccp_point_checks() from public, anon, authenticated;
create trigger haccp_points_checks before insert or update on public.haccp_points
  for each row execute function public.haccp_point_checks();

insert into public.audited_tables (table_name, read_section, org_column, key_column, because)
values ('haccp_points', 'HYGIENE', 'org_id', 'id',
        'A critical limit is what every reading is judged against; an inspector asks who set it and when.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name)
values ('haccp_points', 'min_c'), ('haccp_points', 'max_c'), ('haccp_points', 'active'), ('haccp_points', 'name')
on conflict do nothing;
create trigger haccp_points_field_audit
  after insert or update or delete on public.haccp_points
  for each row execute function public.record_field_changes();

-- ── adopting ────────────────────────────────────────────────────────────────

create or replace function public.adopt_haccp_limit_template(p_org uuid, p_country text default null)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  country text;
  n integer;
begin
  if not coalesce(public.can_write_section('HYGIENE', p_org), false) then
    raise exception 'Adopting monitoring points needs write access to hygiene in this venue.'
      using errcode = 'insufficient_privilege';
  end if;
  country := upper(coalesce(p_country, (select o.country_code from public.organizations o where o.id = p_org)));
  if country = 'UK' then country := 'GB'; end if;
  if not exists (select 1 from public.haccp_limit_templates t where t.country_code = country) then
    country := 'EU';
  end if;

  insert into public.haccp_points (org_id, name, kind, min_c, max_c, template_country)
  select p_org, t.label, t.kind, t.min_c, t.max_c, country
    from public.haccp_limit_templates t
   where t.country_code = country
     and not exists (select 1 from public.haccp_points p where p.org_id = p_org and p.kind = t.kind);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.adopt_haccp_limit_template(uuid, text) from public, anon;
grant execute on function public.adopt_haccp_limit_template(uuid, text) to authenticated;
