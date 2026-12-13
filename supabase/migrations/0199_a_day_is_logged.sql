-- ---------------------------------------------------------------------------
-- The daily log (LOG-002)
-- ---------------------------------------------------------------------------
-- One log per venue per business day: who was in charge of each service,
-- the day's figures as they stood when the log was written, notes by
-- department, follow-ups pointing at the thing itself, and addenda once it
-- is submitted. docs/modules/daily-logs/REUSE.md says what this deliberately
-- does not copy: handovers (0071) are shown in the log, sales and covers come
-- from daily_takings (0065), and events are the forecast's known_events (0107).
--
-- The spec asks for this data model to be approved before it is applied. It
-- was built while yves was away, under their standing instruction to decide on
-- their behalf, and is recorded in DECISIONS.md as awaiting sign-off.
--
-- Three rules carry the weight, and each is a trigger or a policy, not a screen:
--
--   Submitted is locked. After submit nothing in the log or under it changes;
--   a correction is an addendum with its author and time (AGENTS.md §4).
--
--   Sales reach only people who may see sales. A pull of kind SALES is
--   readable only with READ on REVENUE as well as DAILY_LOG. The rows are not
--   sent, rather than sent and hidden ("server never sends hidden data").
--
--   Covers can be corrected but not overwritten. An override carries a reason
--   and keeps the pulled number beside it ("shows both numbers").
-- ---------------------------------------------------------------------------

-- ── 1 · The section ────────────────────────────────────────────────────────

/*
 * Its own section, not HANDOVER's. A commis chef writes handovers; the day's
 * log carries a manager's notes about staff and guests. Seeded by role like
 * every ordinary section (CHEF and ADMIN write, VIEWER reads), since the log
 * is operational, not an HR file. HR_CASES is where an HR file belongs.
 */
insert into public.app_sections
  (code, name, description, sort_order, is_core, scopes_by_unit, seeded_by_role, granted_by_superior)
values
  ('DAILY_LOG', 'Daily log',
   'The day''s record for the venue: who was in charge, the figures, notes by department and follow-ups. Locked once submitted.',
   19, false, false, true, false)
on conflict (code) do nothing;

-- Sold wherever handovers are sold: the log is the manager's half of the same day.
insert into public.plan_sections (plan_code, section_code)
select ps.plan_code, 'DAILY_LOG' from public.plan_sections ps where ps.section_code = 'HANDOVER'
on conflict do nothing;

-- What joining in a role grants is rows since 0168, not a CASE.
insert into public.role_section_defaults (role, section_code, level) values
  ('ADMIN', 'DAILY_LOG', 'WRITE'), ('CHEF', 'DAILY_LOG', 'WRITE'), ('VIEWER', 'DAILY_LOG', 'READ')
on conflict (role, section_code) do nothing;

/*
 * Members who joined before the section existed. The seeder runs when
 * somebody joins, so a section added later would reach nobody until granted
 * by hand, which on a live venue is every chef. Same levels as the defaults.
 * The grid's guard stands aside for a migration (no auth.uid()).
 */
insert into public.member_access (org_id, user_id, section_code, level)
select m.organization_id, m.user_id, 'DAILY_LOG', d.level
  from public.organization_members m
  join public.role_section_defaults d on d.role = m.role and d.section_code = 'DAILY_LOG'
on conflict (org_id, user_id, section_code) where business_unit_id is null do nothing;

-- ── 2 · The tables ─────────────────────────────────────────────────────────

create type public.daily_log_status as enum ('DRAFT', 'SUBMITTED');
create type public.daily_log_pull_kind as enum ('SALES', 'COVERS', 'WEATHER');

create table public.daily_logs (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  on_date date not null,
  status public.daily_log_status not null default 'DRAFT',
  summary text,
  started_by_email text,
  submitted_by uuid,
  submitted_by_email text,
  submitted_at timestamptz,
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_logs_one_a_day unique (org_id, on_date),
  constraint daily_logs_submitted_has_a_time_and_a_name
    check ((status = 'SUBMITTED') = (submitted_at is not null and submitted_by_email is not null))
);

/*
 * Service periods, each with a person in charge. `service` is the same free
 * text handovers use (0071), so lunch here and lunch there line up. The
 * person is an employee where there is one; a name otherwise, because the
 * duty manager on a Sunday may be an agency worker with no record.
 */
create table public.daily_log_periods (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  service text not null,
  person_in_charge_employee_id uuid references public.employees(id) on delete set null,
  person_in_charge_name text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  constraint daily_log_periods_named check (btrim(service) <> ''),
  constraint daily_log_periods_one_each unique (log_id, service),
  constraint daily_log_periods_someone_in_charge
    check (person_in_charge_employee_id is not null or nullif(btrim(person_in_charge_name), '') is not null)
);

/*
 * The day's figures as they stood when somebody pulled them. Append-only: a
 * second pull is a second row, and the newest of a kind is the current one.
 * A photograph, like cost_snapshots (0197), so a takings correction made a
 * week later does not silently rewrite what the log said on the night.
 *
 * Covers are their own kind, apart from sales, so a reader without Revenue
 * still sees how busy the day was.
 */
create table public.daily_log_data_pulls (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  kind public.daily_log_pull_kind not null,
  /* daily_takings, manual, or a provider's name once INT-008 chooses one. */
  source text not null,
  taken_at timestamptz not null default clock_timestamp(),
  taken_by_email text,
  payload jsonb not null default '{}'::jsonb,
  /* Covers only: the number the manager stands behind, and why it differs. */
  override_value numeric(12,2),
  override_reason text,
  constraint daily_log_pulls_source check (btrim(source) <> ''),
  constraint daily_log_pulls_override_is_covers
    check (override_value is null or kind = 'COVERS'),
  constraint daily_log_pulls_override_has_a_reason
    check (override_value is null or nullif(btrim(override_reason), '') is not null),
  constraint daily_log_pulls_override_not_negative
    check (override_value is null or override_value >= 0)
);

create index daily_log_pulls_latest on public.daily_log_data_pulls (log_id, kind, taken_at desc);

/* Notes by department. A null department is the venue as a whole. */
create table public.daily_log_notes (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  business_unit_id uuid references public.business_units(id) on delete restrict,
  body text not null,
  written_by_email text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint daily_log_notes_said_something check (btrim(body) <> '')
);

/*
 * Follow-ups. Like a handover item (0071), one that names a request or a work
 * order is the thing itself: when it is resolved the log says so, rather than
 * a week of logs each retyping "the tap is still broken".
 */
create table public.daily_log_links (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  note text not null,
  request_id uuid references public.requests(id) on delete set null,
  work_order_id uuid references public.work_orders(id) on delete set null,
  employee_task_id uuid references public.employee_tasks(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint daily_log_links_said_something check (btrim(note) <> ''),
  constraint daily_log_links_one_thing check (num_nonnulls(request_id, work_order_id, employee_task_id) <= 1)
);

/* After submit, the only way to add to a log. Author and time are the database's. */
create table public.daily_log_addenda (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  log_id uuid not null references public.daily_logs(id) on delete cascade,
  body text not null,
  written_by uuid,
  written_by_email text not null,
  created_at timestamptz not null default clock_timestamp(),
  constraint daily_log_addenda_said_something check (btrim(body) <> '')
);

create index daily_log_children_periods on public.daily_log_periods (log_id);
create index daily_log_children_notes on public.daily_log_notes (log_id);
create index daily_log_children_links on public.daily_log_links (log_id);
create index daily_log_children_addenda on public.daily_log_addenda (log_id, created_at);

-- ── 3 · What the client is not trusted to state ─────────────────────────────

create or replace function public.enforce_daily_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
begin
  if tg_op = 'DELETE' then
    -- A venue being deleted takes its logs with it (0176's escape hatch).
    if old.status = 'SUBMITTED'
       and exists (select 1 from public.organizations where id = old.org_id) then
      raise exception 'a submitted log is kept; add an addendum instead of deleting it'
        using errcode = 'check_violation';
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    -- Born a draft, whatever the client sent: submitting is its own act.
    new.status := 'DRAFT';
    new.submitted_by := null;
    new.submitted_by_email := null;
    new.submitted_at := null;
    new.version := 1;
    new.started_by_email := coalesce(caller_email, nullif(btrim(new.started_by_email), ''));
    return new;
  end if;

  if old.status = 'SUBMITTED' then
    raise exception 'this log was submitted and is locked; add an addendum'
      using errcode = 'check_violation';
  end if;

  if new.org_id <> old.org_id or new.on_date <> old.on_date then
    raise exception 'a log stays the venue''s log for its own day';
  end if;

  if new.status = 'SUBMITTED' then
    if caller_email is null then
      raise exception 'a log is submitted by a person, who is named on it';
    end if;
    new.submitted_by := auth.uid();
    new.submitted_by_email := caller_email;
    new.submitted_at := clock_timestamp();
  else
    new.submitted_by := null;
    new.submitted_by_email := null;
    new.submitted_at := null;
  end if;

  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

create trigger daily_logs_enforce
  before insert or update or delete on public.daily_logs
  for each row execute function public.enforce_daily_log();

/*
 * Everything under a log: the venue is the log's, whatever the client sent,
 * and nothing changes once the log is submitted. One function for four
 * tables, so the lock cannot be forgotten on one of them.
 */
create or replace function public.enforce_daily_log_child()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  parent record;
  ref record := case when tg_op = 'DELETE' then old else new end;
begin
  select l.org_id, l.status into parent from public.daily_logs l where l.id = ref.log_id;

  if not found then
    -- The log itself is being deleted, or the venue is: the cascade may go.
    if tg_op = 'DELETE' then return old; end if;
    raise exception 'there is no such log';
  end if;

  if parent.status = 'SUBMITTED' then
    raise exception 'this log was submitted and is locked; add an addendum'
      using errcode = 'check_violation';
  end if;

  if tg_op = 'DELETE' then return old; end if;

  if tg_op = 'UPDATE' and new.log_id <> old.log_id then
    raise exception 'an entry stays on the log it was written in';
  end if;
  new.org_id := parent.org_id;

  if tg_table_name = 'daily_log_notes' then
    if new.business_unit_id is not null and not exists (
         select 1 from public.business_units b where b.id = new.business_unit_id and b.org_id = parent.org_id) then
      raise exception 'that department is not this venue''s';
    end if;
    if tg_op = 'INSERT' then
      new.written_by_email := coalesce(caller_email, nullif(btrim(new.written_by_email), ''));
    else
      new.written_by_email := old.written_by_email;
      new.updated_at := now();
    end if;
  elsif tg_table_name = 'daily_log_data_pulls' then
    -- Append-only: a correction is a newer pull, and the stamp is the database's.
    if tg_op = 'UPDATE' then
      raise exception 'a pull is a photograph of the day; take a new one rather than editing it';
    end if;
    new.taken_at := clock_timestamp();
    new.taken_by_email := coalesce(caller_email, nullif(btrim(new.taken_by_email), ''));
  elsif tg_table_name = 'daily_log_periods' then
    if new.person_in_charge_employee_id is not null and not exists (
         select 1 from public.employees e where e.id = new.person_in_charge_employee_id and e.org_id = parent.org_id) then
      raise exception 'that person is not on this venue''s staff';
    end if;
  end if;

  return new;
end $$;

create trigger daily_log_periods_enforce before insert or update or delete on public.daily_log_periods
  for each row execute function public.enforce_daily_log_child();
create trigger daily_log_data_pulls_enforce before insert or update or delete on public.daily_log_data_pulls
  for each row execute function public.enforce_daily_log_child();
create trigger daily_log_notes_enforce before insert or update or delete on public.daily_log_notes
  for each row execute function public.enforce_daily_log_child();
create trigger daily_log_links_enforce before insert or update or delete on public.daily_log_links
  for each row execute function public.enforce_daily_log_child();

create or replace function public.enforce_daily_log_addendum()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  parent record;
begin
  select l.org_id, l.status into parent from public.daily_logs l where l.id = new.log_id;
  if not found then
    raise exception 'there is no such log';
  end if;
  if parent.status <> 'SUBMITTED' then
    raise exception 'a draft is edited, not added to; addenda follow a submitted log';
  end if;
  if caller_email is null then
    raise exception 'an addendum is written by a person, who is named on it';
  end if;
  new.org_id := parent.org_id;
  new.written_by := auth.uid();
  new.written_by_email := caller_email;
  new.created_at := clock_timestamp();
  return new;
end $$;

create trigger daily_log_addenda_enforce before insert on public.daily_log_addenda
  for each row execute function public.enforce_daily_log_addendum();

-- ── 4 · Who may read and write ─────────────────────────────────────────────

create trigger daily_logs_section_guard before insert or update or delete on public.daily_logs
  for each row execute function public.require_section_write('DAILY_LOG');
create trigger daily_log_periods_section_guard before insert or update or delete on public.daily_log_periods
  for each row execute function public.require_section_write('DAILY_LOG');
create trigger daily_log_data_pulls_section_guard before insert or update or delete on public.daily_log_data_pulls
  for each row execute function public.require_section_write('DAILY_LOG');
create trigger daily_log_notes_section_guard before insert or update or delete on public.daily_log_notes
  for each row execute function public.require_section_write('DAILY_LOG');
create trigger daily_log_links_section_guard before insert or update or delete on public.daily_log_links
  for each row execute function public.require_section_write('DAILY_LOG');
create trigger daily_log_addenda_section_guard before insert on public.daily_log_addenda
  for each row execute function public.require_section_write('DAILY_LOG');

insert into public.section_read_rules (table_name, section_code) values
  ('daily_logs', 'DAILY_LOG'), ('daily_log_periods', 'DAILY_LOG'), ('daily_log_data_pulls', 'DAILY_LOG'),
  ('daily_log_notes', 'DAILY_LOG'), ('daily_log_links', 'DAILY_LOG'), ('daily_log_addenda', 'DAILY_LOG')
on conflict (table_name) do update set section_code = 'DAILY_LOG', shared_because = null;

alter table public.daily_logs enable row level security;
alter table public.daily_log_periods enable row level security;
alter table public.daily_log_data_pulls enable row level security;
alter table public.daily_log_notes enable row level security;
alter table public.daily_log_links enable row level security;
alter table public.daily_log_addenda enable row level security;

-- Read: DAILY_LOG. Write policies are split from read so a FOR ALL policy
-- cannot quietly widen SELECT.
do $$
declare
  t text;
begin
  foreach t in array array['daily_logs', 'daily_log_periods', 'daily_log_notes', 'daily_log_links'] loop
    execute format('create policy %I on public.%I for select to authenticated using (public.can_read_section(''DAILY_LOG'', org_id))', t || '_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.auth_can_write(org_id))', t || '_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id))', t || '_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.auth_can_write(org_id))', t || '_delete', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

/*
 * Sales: DAILY_LOG and REVENUE both. The other kinds need only the log.
 * Insert carries the same condition, so somebody without Revenue cannot
 * write a sales figure they would not be allowed to read back.
 */
create policy daily_log_data_pulls_read on public.daily_log_data_pulls for select to authenticated
  using (public.can_read_section('DAILY_LOG', org_id)
         and (kind <> 'SALES' or public.can_read_section('REVENUE', org_id)));
create policy daily_log_data_pulls_insert on public.daily_log_data_pulls for insert to authenticated
  with check (public.auth_can_write(org_id)
              and (kind <> 'SALES' or public.can_read_section('REVENUE', org_id)));
create policy daily_log_data_pulls_delete on public.daily_log_data_pulls for delete to authenticated
  using (public.auth_can_write(org_id));
revoke all on public.daily_log_data_pulls from anon, authenticated;
grant select, insert, delete on public.daily_log_data_pulls to authenticated;

create policy daily_log_addenda_read on public.daily_log_addenda for select to authenticated
  using (public.can_read_section('DAILY_LOG', org_id));
create policy daily_log_addenda_insert on public.daily_log_addenda for insert to authenticated
  with check (public.auth_can_write(org_id));
revoke all on public.daily_log_addenda from anon, authenticated;
grant select, insert on public.daily_log_addenda to authenticated;
