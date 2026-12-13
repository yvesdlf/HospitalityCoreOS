-- ---------------------------------------------------------------------------
-- VER-002 and VER-003: the verifier's flags, a person's decision on each,
-- and the owner's settings
-- ---------------------------------------------------------------------------
-- The rule checks (VER-001, engine/verifier.ts) run on a device, offline,
-- over records already saved. What they find is stored here as a flag, and a
-- supervisor accepts or dismisses it. The spec's rules, and where each is
-- held:
--
--   Suggestion only. Nothing here touches a HACCP record, a cooling log or
--   a stock movement, and no trigger on those tables reads this one. A flag
--   cannot block or edit the work it is about.
--   About the record, not the person. A flag names a record and the inputs
--   the check read. Who completed the record is looked up only to stop
--   them deciding their own flag (AGENTS §5), and is never stored here.
--   Every flag stores the check, the rules version and a hash of its
--   inputs. The hash is the database's, over jsonb (whose text form puts
--   keys in a fixed order), so the same finding is one flag however many
--   devices or runs report it.
--   A human outcome is recorded, once, appended, with who and when.
--   Off means off. A check the owner has not switched on cannot raise a
--   flag, whatever an old device still has cached. Every check starts off,
--   because VER-007's per-country legal review comes before a venue turns
--   any on.
--
-- Settings are the owner's (spec: "owner settings", manage_verifier), named
-- by organisation as every owner check must be (AGENTS §1), and every
-- change is in the field audit (0126).
--
-- This is a data model, which the spec says is yves's to sign off. Built on
-- their behalf while they were away; DECISIONS records it.
-- ---------------------------------------------------------------------------

-- ── 1 · The section ────────────────────────────────────────────────────────

/*
 * Its own section, read and written by the people who supervise the work,
 * not by everybody who does it. A cook who completes a reading does not
 * need to see what the verifier thought of the kitchen's readings.
 */
insert into public.app_sections
  (code, name, description, sort_order, is_core, scopes_by_unit, seeded_by_role, granted_by_superior)
values
  ('VERIFIER', 'Verifier',
   'Flags the rule checks raise on saved records, for a supervisor to accept or dismiss. Suggestions only.',
   42, false, false, true, false)
on conflict (code) do nothing;

insert into public.plan_sections (plan_code, section_code)
select ps.plan_code, 'VERIFIER' from public.plan_sections ps where ps.section_code = 'HYGIENE'
on conflict do nothing;

-- A viewer is stated, not left out: NONE is a decision, an absent row is an oversight.
insert into public.role_section_defaults (role, section_code, level) values
  ('ADMIN', 'VERIFIER', 'WRITE'), ('CHEF', 'VERIFIER', 'WRITE'), ('VIEWER', 'VERIFIER', 'NONE')
on conflict (role, section_code) do nothing;

insert into public.member_access (org_id, user_id, section_code, level)
select m.organization_id, m.user_id, 'VERIFIER', d.level
  from public.organization_members m
  join public.role_section_defaults d on d.role = m.role and d.section_code = 'VERIFIER'
on conflict (org_id, user_id, section_code) where business_unit_id is null do nothing;

-- ── 2 · The owner's settings ───────────────────────────────────────────────

/* The same seven keys as CHECKS in engine/verifier.ts; the suite holds them together. */
create or replace function public.verifier_check_keys()
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array['READING_IMPOSSIBLE', 'READING_COPIED', 'READING_BEFORE_ITS_TIME', 'READING_LATE',
               'COOLING_OUT_OF_ORDER', 'COUNT_IMPOSSIBLE', 'COUNT_TWICE'];
$$;

create table public.verifier_settings (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  check_key text not null,
  enabled boolean not null default false,
  threshold numeric(10,2) not null,
  updated_by_email text,
  updated_at timestamptz not null default now(),
  constraint verifier_settings_one_each unique (org_id, check_key),
  constraint verifier_settings_known_check check (check_key = any (public.verifier_check_keys())),
  constraint verifier_settings_threshold_sane check (threshold >= 0)
);

create or replace function public.seed_verifier_settings(p_org uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.verifier_settings (org_id, check_key, enabled, threshold)
  select p_org, k, false, t
    from (values ('READING_IMPOSSIBLE', 150), ('READING_COPIED', 2), ('READING_BEFORE_ITS_TIME', 0),
                 ('READING_LATE', 120), ('COOLING_OUT_OF_ORDER', 1), ('COUNT_IMPOSSIBLE', 0),
                 ('COUNT_TWICE', 60)) v(k, t)
  on conflict (org_id, check_key) do nothing;
$$;
revoke execute on function public.seed_verifier_settings(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_verifier_settings', 'The verifier''s checks, every one off (0203)'
  from public.organization_seeders
on conflict (function_name) do nothing;

select public.seed_verifier_settings(id) from public.organizations;

/*
 * Only the enabled flag and the threshold change, and only by an owner of
 * this organisation. A row is never added or removed by hand: the seven are
 * the seeder's, so a typo cannot make an eighth check that nothing runs.
 */
create or replace function public.enforce_verifier_setting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.auth_is_owner(old.org_id) then
    raise exception 'only an owner of this venue changes the verifier''s checks' using errcode = '42501';
  end if;
  if new.org_id <> old.org_id or new.check_key <> old.check_key then
    raise exception 'a setting stays with its venue and its check';
  end if;
  new.updated_by_email := coalesce(auth.jwt() ->> 'email', new.updated_by_email);
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger verifier_settings_enforce before update on public.verifier_settings
  for each row execute function public.enforce_verifier_setting();

alter table public.verifier_settings enable row level security;
create policy verifier_settings_read on public.verifier_settings for select to authenticated
  using (public.can_read_section('VERIFIER', org_id));
create policy verifier_settings_update on public.verifier_settings for update to authenticated
  using (public.auth_is_owner(org_id)) with check (public.auth_is_owner(org_id));
grant select, update (enabled, threshold) on public.verifier_settings to authenticated;

insert into public.audited_tables (table_name, read_section, org_column, key_column, because)
values ('verifier_settings', 'VERIFIER', 'org_id', 'id',
        'Switching a check on or off decides what supervisors are shown about staff work; who did it, and when, is part of the record.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name) values
  ('verifier_settings', 'enabled'), ('verifier_settings', 'threshold')
on conflict do nothing;
create trigger verifier_settings_field_audit
  after insert or update or delete on public.verifier_settings
  for each row execute function public.record_field_changes();

-- ── 3 · Flags ──────────────────────────────────────────────────────────────

create table public.verifier_flags (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  check_key text not null,
  rules_version text not null,
  record_table text not null,
  record_id uuid not null,
  detail text not null,
  inputs jsonb not null,
  inputs_hash text not null,
  raised_by_email text,
  raised_at timestamptz not null default clock_timestamp(),
  constraint verifier_flags_known_check check (check_key = any (public.verifier_check_keys())),
  constraint verifier_flags_known_record check (record_table in ('haccp_records', 'cooling_logs', 'stock_movements')),
  constraint verifier_flags_said_something check (btrim(detail) <> '' and btrim(rules_version) <> ''),
  constraint verifier_flags_once unique (org_id, check_key, record_table, record_id, inputs_hash)
);

create index verifier_flags_by_record on public.verifier_flags (record_table, record_id);

/* The organisation a checked record belongs to, or null when there is no such record. */
create or replace function public.verifier_record_org(p_table text, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case p_table
    when 'haccp_records'   then (select org_id from public.haccp_records where id = p_id)
    when 'cooling_logs'    then (select org_id from public.cooling_logs where id = p_id)
    when 'stock_movements' then (select org_id from public.stock_movements where id = p_id)
  end;
$$;
revoke execute on function public.verifier_record_org(text, uuid) from public, anon, authenticated;

create or replace function public.enforce_verifier_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  rec_org uuid := public.verifier_record_org(new.record_table, new.record_id);
begin
  -- The flag belongs where its record does, whatever the client sent.
  if rec_org is null or not (rec_org in (select public.auth_org_ids()) or auth.uid() is null) then
    raise exception 'no such record' using errcode = '42501';
  end if;
  new.org_id := rec_org;
  if not exists (select 1 from public.verifier_settings s
                  where s.org_id = rec_org and s.check_key = new.check_key and s.enabled) then
    raise exception 'that check is switched off for this venue' using errcode = '55000';
  end if;
  new.inputs_hash := encode(extensions.digest(new.inputs::text, 'sha256'), 'hex');
  new.raised_by_email := coalesce(auth.jwt() ->> 'email', new.raised_by_email);
  new.raised_at := clock_timestamp();
  return new;
end;
$$;

create trigger verifier_flags_enforce before insert on public.verifier_flags
  for each row execute function public.enforce_verifier_flag();
create trigger verifier_flags_section_guard before insert on public.verifier_flags
  for each row execute function public.require_section_write('VERIFIER');

alter table public.verifier_flags enable row level security;
create policy verifier_flags_read on public.verifier_flags for select to authenticated
  using (public.can_read_section('VERIFIER', org_id));
create policy verifier_flags_insert on public.verifier_flags for insert to authenticated
  with check (public.auth_can_write(org_id));
-- No update and no delete: a flag is what the check found, kept with its outcome.
grant select, insert on public.verifier_flags to authenticated;

-- ── 4 · Outcomes ───────────────────────────────────────────────────────────

create table public.verifier_flag_outcomes (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  flag_id uuid not null references public.verifier_flags(id) on delete cascade,
  outcome text not null,
  reason text,
  decided_by uuid,
  decided_by_email text,
  decided_at timestamptz not null default clock_timestamp(),
  constraint verifier_flag_outcomes_once unique (flag_id),
  constraint verifier_flag_outcomes_kind check (outcome in ('ACCEPTED', 'DISMISSED')),
  -- A dismissal says why, so the next reader knows it was looked at, not waved through.
  constraint verifier_flag_outcomes_dismissal_has_a_reason
    check (outcome <> 'DISMISSED' or nullif(btrim(reason), '') is not null)
);

/* Whether the signed-in person did the work a record holds. */
create or replace function public.verifier_did_the_work(p_table text, p_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case p_table
    when 'haccp_records' then exists (
      select 1 from public.haccp_records r where r.id = p_id
         and lower(r.completed_by_email) = lower(auth.jwt() ->> 'email'))
    when 'cooling_logs' then exists (
      select 1 from public.cooling_logs l where l.id = p_id
         and lower(l.started_by_email) = lower(auth.jwt() ->> 'email'))
      or exists (
      select 1 from public.cooling_readings c where c.cooling_log_id = p_id
         and lower(c.read_by_email) = lower(auth.jwt() ->> 'email'))
    when 'stock_movements' then exists (
      select 1 from public.stock_movements m where m.id = p_id
         and (m.actor_id = auth.uid() or lower(m.actor_email) = lower(auth.jwt() ->> 'email')))
    else false
  end;
$$;
revoke execute on function public.verifier_did_the_work(text, uuid) from public, anon, authenticated;

create or replace function public.enforce_verifier_outcome()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.verifier_flags;
begin
  select * into f from public.verifier_flags where id = new.flag_id;
  if not found then
    raise exception 'no such flag' using errcode = '42501';
  end if;
  new.org_id := f.org_id;
  if auth.uid() is not null and public.verifier_did_the_work(f.record_table, f.record_id) then
    raise exception 'nobody decides a flag on their own work'
      using errcode = '42501', hint = 'Another supervisor reviews it.';
  end if;
  new.decided_by := auth.uid();
  new.decided_by_email := coalesce(auth.jwt() ->> 'email', new.decided_by_email);
  new.decided_at := clock_timestamp();
  new.reason := nullif(btrim(new.reason), '');
  return new;
end;
$$;

create trigger verifier_flag_outcomes_enforce before insert on public.verifier_flag_outcomes
  for each row execute function public.enforce_verifier_outcome();
create trigger verifier_flag_outcomes_section_guard before insert on public.verifier_flag_outcomes
  for each row execute function public.require_section_write('VERIFIER');

alter table public.verifier_flag_outcomes enable row level security;
create policy verifier_flag_outcomes_read on public.verifier_flag_outcomes for select to authenticated
  using (public.can_read_section('VERIFIER', org_id));
create policy verifier_flag_outcomes_insert on public.verifier_flag_outcomes for insert to authenticated
  with check (public.auth_can_write(org_id));
grant select, insert on public.verifier_flag_outcomes to authenticated;

insert into public.section_read_rules (table_name, section_code) values
  ('verifier_settings', 'VERIFIER'),
  ('verifier_flags', 'VERIFIER'),
  ('verifier_flag_outcomes', 'VERIFIER')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;
