-- ---------------------------------------------------------------------------
-- HAC-002: tasks from each sheet's frequency and the venue's shifts, and a
-- missed one stays visible
-- ---------------------------------------------------------------------------
-- haccp_outstanding (0039) says how many days since a sheet was last done.
-- That answers "is the chiller log kept", not "was this evening's check
-- done": a sheet filled in every morning and never in the evening looks
-- kept. An inspector reads the gaps, so the gaps have to be records.
--
--   haccp_shifts     the venue's service shifts for checks (name, start,
--                    end; an end before the start runs past midnight).
--                    Starts with Morning 06:00-15:00 and Evening
--                    15:00-23:00, from a registered seeder.
--   haccp_tasks      one row per check that was due: per shift for
--                    PER_SHIFT sheets, per day for DAILY, and one per
--                    week, month, quarter or year for the rest, dated from
--                    the period's first day and due when it ends. AS_NEEDED
--                    sheets have none. A ledger: nobody updates or deletes
--                    a task, so a missed check cannot be tidied away, and a
--                    sheet whose frequency changes later keeps the tasks it
--                    already had.
--   generate_haccp_tasks(org, day)
--                    idempotent; run hourly for today and tomorrow in every
--                    venue, and by the screen when it opens.
--   completion       a record completes the earliest open task for its
--                    sheet whose period covers the record's date and, for a
--                    per-shift task, whose shift it names (case ignored). A
--                    record naming no shift completes the earliest open
--                    shift that day.
--   haccp_task_status  DONE (late if recorded after it was due), DUE, or
--                    MISSED.
-- ---------------------------------------------------------------------------

create table public.haccp_shifts (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations(id) on delete cascade,
  name        text not null check (btrim(name) <> ''),
  starts_at   time not null,
  ends_at     time not null,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  constraint haccp_shifts_has_length check (starts_at <> ends_at),
  unique (org_id, name)
);
alter table public.haccp_shifts enable row level security;
revoke all on public.haccp_shifts from anon;
grant select, insert, update, delete on public.haccp_shifts to authenticated;
create trigger haccp_shifts_set_org before insert on public.haccp_shifts
  for each row execute function public.set_org_id();
create trigger haccp_shifts_section_guard before insert or update or delete on public.haccp_shifts
  for each row execute function public.require_section_write('HYGIENE');
create policy haccp_shifts_read on public.haccp_shifts for select to authenticated
  using (public.can_read_section('HYGIENE', org_id));
-- Separate policies, not one FOR ALL: a FOR ALL policy also grants SELECT,
-- and auth_can_write is true for any CHEF, whatever their grid says.
create policy haccp_shifts_insert on public.haccp_shifts for insert to authenticated
  with check (public.auth_can_write(org_id));
create policy haccp_shifts_update on public.haccp_shifts for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
create policy haccp_shifts_delete on public.haccp_shifts for delete to authenticated
  using (public.auth_can_write(org_id));
insert into public.section_read_rules (table_name, section_code)
values ('haccp_shifts', 'HYGIENE')
on conflict (table_name) do update set section_code = 'HYGIENE', shared_because = null;

create or replace function public.seed_haccp_shifts(p_org uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  -- Only for a venue with none: a venue that deleted these and wrote its own
  -- does not get them back on the next seeding run.
  if exists (select 1 from public.haccp_shifts s where s.org_id = p_org) then
    return;
  end if;
  insert into public.haccp_shifts (org_id, name, starts_at, ends_at) values
    (p_org, 'Morning', '06:00', '15:00'),
    (p_org, 'Evening', '15:00', '23:00');
end $$;
revoke all on function public.seed_haccp_shifts(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_haccp_shifts', 'The shifts HACCP checks are due in (0191)'
  from public.organization_seeders
on conflict (function_name) do nothing;

-- The seeder runs as the migration owner, so the section guard (which asks
-- auth.uid()) does not apply; the loop is the same as every other seeder's.
do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_haccp_shifts(o.id);
  end loop;
end $$;

-- ── tasks ───────────────────────────────────────────────────────────────────

create table public.haccp_tasks (
  id           uuid primary key default gen_random_uuid(),
  org_id       uuid not null references public.organizations(id) on delete cascade,
  form_id      uuid not null references public.haccp_forms(id) on delete cascade,
  -- The day, or the first day of the week, month, quarter or year it covers.
  covers_date  date not null,
  period_end   date not null,
  shift_name   text,
  due_at       timestamptz not null,
  record_id    uuid references public.haccp_records(id) on delete set null,
  created_at   timestamptz not null default now()
);
create unique index haccp_tasks_once on public.haccp_tasks (form_id, covers_date, coalesce(shift_name, ''));
create index on public.haccp_tasks (org_id, due_at);

alter table public.haccp_tasks enable row level security;
revoke all on public.haccp_tasks from anon, authenticated;
grant select on public.haccp_tasks to authenticated;
create policy haccp_tasks_read on public.haccp_tasks for select to authenticated
  using (public.can_read_section('HYGIENE', org_id));
insert into public.section_read_rules (table_name, section_code)
values ('haccp_tasks', 'HYGIENE')
on conflict (table_name) do update set section_code = 'HYGIENE', shared_because = null;

/*
 * Link open tasks to records that complete them. Shared by generation (a
 * record may come before its task exists: the screen opened after the check
 * was written) and by the record trigger.
 */
create or replace function public.link_haccp_tasks(p_form uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  r record;
  task uuid;
begin
  for r in
    select h.id, h.covers_date, nullif(lower(btrim(h.shift)), '') as shift
      from public.haccp_records h
     where h.form_id = p_form
       and not exists (select 1 from public.haccp_tasks t where t.record_id = h.id)
     order by h.covers_date, h.completed_at
  loop
    select t.id into task from public.haccp_tasks t
     where t.form_id = p_form and t.record_id is null
       and r.covers_date >= t.covers_date and r.covers_date < t.period_end
       and (t.shift_name is null or r.shift is null or lower(t.shift_name) = r.shift)
     order by t.due_at
     limit 1;
    if task is not null then
      update public.haccp_tasks set record_id = r.id where id = task;
    end if;
  end loop;
end $$;
revoke all on function public.link_haccp_tasks(uuid) from public, anon, authenticated;

create or replace function public.generate_haccp_tasks(p_org uuid, p_day date)
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  tz text;
  f record;
  s record;
  period_start date;
  period_end date;
  n integer := 0;
  added integer;
begin
  -- auth.uid() is null for the timer, which generates for every venue.
  if auth.uid() is not null and not coalesce(public.can_read_section('HYGIENE', p_org), false) then
    raise exception 'Generating checks needs access to hygiene in this venue.'
      using errcode = 'insufficient_privilege';
  end if;
  select coalesce(o.timezone, 'UTC') into tz from public.organizations o where o.id = p_org;

  for f in select * from public.haccp_forms h
            where h.org_id = p_org and h.active and h.frequency <> 'AS_NEEDED' loop
    if f.frequency = 'PER_SHIFT' then
      for s in select * from public.haccp_shifts x where x.org_id = p_org and x.active loop
        insert into public.haccp_tasks (org_id, form_id, covers_date, period_end, shift_name, due_at)
        values (p_org, f.id, p_day, p_day + 1, s.name,
                ((p_day + case when s.ends_at < s.starts_at then 1 else 0 end) + s.ends_at) at time zone tz)
        on conflict do nothing;
        get diagnostics added = row_count;
        n := n + added;
      end loop;
    else
      period_start := case f.frequency
        when 'DAILY'     then p_day
        when 'WEEKLY'    then date_trunc('week', p_day)::date
        when 'MONTHLY'   then date_trunc('month', p_day)::date
        when 'QUARTERLY' then date_trunc('quarter', p_day)::date
        else date_trunc('year', p_day)::date end;
      period_end := case f.frequency
        when 'DAILY'     then period_start + 1
        when 'WEEKLY'    then period_start + 7
        when 'MONTHLY'   then (period_start + interval '1 month')::date
        when 'QUARTERLY' then (period_start + interval '3 months')::date
        else (period_start + interval '1 year')::date end;
      insert into public.haccp_tasks (org_id, form_id, covers_date, period_end, shift_name, due_at)
      values (p_org, f.id, period_start, period_end, null, period_end::timestamp at time zone tz)
      on conflict do nothing;
      get diagnostics added = row_count;
      n := n + added;
    end if;
    perform public.link_haccp_tasks(f.id);
  end loop;
  return n;
end $$;
revoke all on function public.generate_haccp_tasks(uuid, date) from public, anon;
grant execute on function public.generate_haccp_tasks(uuid, date) to authenticated;

create or replace function public.haccp_record_completes_task()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform public.link_haccp_tasks(new.form_id);
  return null;
end $$;
revoke all on function public.haccp_record_completes_task() from public, anon, authenticated;
create trigger haccp_records_complete_task after insert on public.haccp_records
  for each row execute function public.haccp_record_completes_task();

create view public.haccp_task_status with (security_invoker = true) as
  select t.id, t.org_id, t.form_id, t.covers_date, t.period_end, t.shift_name, t.due_at, t.record_id,
         case when t.record_id is not null then 'DONE'
              when now() > t.due_at then 'MISSED'
              else 'DUE' end as status,
         coalesce(r.completed_at > t.due_at, false) as late,
         r.completed_by_email, r.completed_at
    from public.haccp_tasks t
    left join public.haccp_records r on r.id = t.record_id;
grant select on public.haccp_task_status to authenticated;

-- ── the timer ───────────────────────────────────────────────────────────────

create or replace function public.generate_all_haccp_tasks()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  o record;
  n integer := 0;
  today date;
begin
  for o in select id, coalesce(timezone, 'UTC') as tz from public.organizations loop
    today := (now() at time zone o.tz)::date;
    n := n + public.generate_haccp_tasks(o.id, today) + public.generate_haccp_tasks(o.id, today + 1);
  end loop;
  return n;
end $$;
revoke all on function public.generate_all_haccp_tasks() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('generate-haccp-tasks');
exception when others then
  null;   -- Not scheduled yet, the normal case on a fresh database.
end $$;
select cron.schedule('generate-haccp-tasks', '7 * * * *',
  $job$ select public.generate_all_haccp_tasks() $job$);
