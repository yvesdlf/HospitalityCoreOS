-- ---------------------------------------------------------------------------
-- HSK-008: public areas cleaned on a schedule (Gap Brief Part 2 §4.1)
-- ---------------------------------------------------------------------------
-- "public_areas: location_id, name (lobby, pool, gym, restrooms), cleaning
-- frequency." The areas themselves were already locations of kind
-- PUBLIC_AREA, and a PUBLIC_AREA task kind existed, but nothing raised the
-- tasks. Somebody had to remember the pool.
--
-- A schedule says how often: every N days, and how many times on such a day
-- (a lobby twice, restrooms every couple of hours). raise_public_area_tasks()
-- makes the day's tasks, unassigned, for the supervisor to hand out with the
-- rooms. It is safe to run again: a day that already has its tasks gets no
-- more. pg_cron runs it hourly, which matters for venues ahead of UTC, whose
-- day starts first. It uses each venue's own date. A venue with housekeeping
-- switched off (0298) gets nothing.
--
-- Kitchen and front-of-house cleaning are not this: they are the HACCP
-- cleaning schedule (the brief's scope note, §1).
-- ---------------------------------------------------------------------------

create table if not exists public.public_area_schedules (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  location_id       uuid not null references public.locations (id) on delete cascade,
  every_days        integer not null default 1 check (every_days between 1 and 31),
  times_per_day     integer not null default 1 check (times_per_day between 1 and 24),
  standard_minutes  integer not null default 20 check (standard_minutes between 1 and 480),
  starts_on         date not null,
  active            boolean not null default true,
  note              text,
  created_by_email  text,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  unique (location_id)
);
alter table public.public_area_schedules enable row level security;
revoke all on public.public_area_schedules from anon;
grant select, insert, update, delete on public.public_area_schedules to authenticated;
drop policy if exists public_area_schedules_read on public.public_area_schedules;
create policy public_area_schedules_read on public.public_area_schedules for select to authenticated
  using (public.can_read_section('HOUSEKEEPING', org_id));
drop policy if exists public_area_schedules_write on public.public_area_schedules;
create policy public_area_schedules_write on public.public_area_schedules for all to authenticated
  using (public.can_write_section('HOUSEKEEPING', org_id))
  with check (public.can_write_section('HOUSEKEEPING', org_id));

drop trigger if exists public_area_schedules_set_org on public.public_area_schedules;
create trigger public_area_schedules_set_org before insert on public.public_area_schedules
  for each row execute function public.set_org_id();
drop trigger if exists public_area_schedules_section_guard on public.public_area_schedules;
create trigger public_area_schedules_section_guard before insert or update or delete on public.public_area_schedules
  for each row execute function public.require_section_write('HOUSEKEEPING');

create or replace function public.check_public_area_schedule() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text;
begin
  select l.kind::text into k from public.locations l where l.id = new.location_id and l.org_id = new.org_id;
  if k is null then
    raise exception 'that place is not one of this venue''s' using errcode = '23514';
  end if;
  if k <> 'PUBLIC_AREA' then
    raise exception 'a cleaning schedule here is for public areas; rooms are cleaned from the board, kitchens from HACCP'
      using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    new.starts_on := coalesce(new.starts_on, public.venue_today(new.org_id));
    new.created_by_email := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  end if;
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists public_area_schedules_z_check on public.public_area_schedules;
-- z_ so it runs after set_org_id has filled org_id.
create trigger public_area_schedules_z_check before insert or update on public.public_area_schedules
  for each row execute function public.check_public_area_schedule();
-- starts_on is filled by the trigger, so it may be left out.
alter table public.public_area_schedules alter column starts_on drop not null;
alter table public.public_area_schedules drop constraint if exists public_area_schedules_starts_on_set;

/*
 * One venue, or every venue. Returns how many tasks were made.
 * Due when the days since starts_on divide by every_days. Short of
 * times_per_day by however many PUBLIC_AREA tasks the area already has today
 * (a cancelled one does not count, so it is raised again; a rejected one is still owed and does).
 */
create or replace function public.raise_public_area_tasks(p_org uuid default null)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  s record;
  today date;
  have integer;
  made integer := 0;
begin
  for s in select ps.*, l.name as area from public.public_area_schedules ps
             join public.locations l on l.id = ps.location_id
            where ps.active and (p_org is null or ps.org_id = p_org)
              and public.module_enabled(ps.org_id, 'HOUSEKEEPING')
  loop
    today := public.venue_today(s.org_id);
    continue when today < s.starts_on or (today - s.starts_on) % s.every_days <> 0;
    select count(*) into have from public.housekeeping_tasks t
     where t.location_id = s.location_id and t.kind = 'PUBLIC_AREA' and t.task_date = today
       and t.status <> 'CANCELLED';
    for i in have + 1 .. s.times_per_day loop
      insert into public.housekeeping_tasks (org_id, location_id, kind, task_date, standard_minutes, note)
      values (s.org_id, s.location_id, 'PUBLIC_AREA', today, s.standard_minutes,
              case when s.times_per_day > 1 then 'Clean ' || i || ' of ' || s.times_per_day || ' today' end);
      made := made + 1;
    end loop;
  end loop;
  return made;
end $$;
revoke all on function public.raise_public_area_tasks(uuid) from public, anon;
-- A supervisor may raise their own venue's now, rather than wait for the hour.
create or replace function public.raise_my_public_area_tasks(p_org uuid)
returns integer language plpgsql security definer set search_path = '' as $$
begin
  if not public.can_write_section('HOUSEKEEPING', p_org) then
    raise exception 'raising cleaning tasks needs Housekeeping write access' using errcode = '42501';
  end if;
  return public.raise_public_area_tasks(p_org);
end $$;
revoke all on function public.raise_my_public_area_tasks(uuid) from public, anon;
grant execute on function public.raise_my_public_area_tasks(uuid) to authenticated;

do $$
begin
  perform cron.unschedule('raise-public-area-tasks') where exists (select 1 from cron.job where jobname = 'raise-public-area-tasks');
exception when others then null;
end $$;
select cron.schedule('raise-public-area-tasks', '35 * * * *', $job$ select public.raise_public_area_tasks() $job$);

select public.agent_guard_all();

-- Read by whoever reads Housekeeping (test 25 classifies every guarded table).
insert into public.section_read_rules (table_name, section_code) values ('public_area_schedules', 'HOUSEKEEPING')
on conflict do nothing;
