-- ---------------------------------------------------------------------------
-- PPL-002: a week of rota is copied, published in one go, and the people on
-- it are told
-- ---------------------------------------------------------------------------
-- The rota was built one shift at a time and published one shift at a time,
-- and nobody heard about it unless they looked. Three additions:
--
--   copy_rota_week(org, from Monday, to Monday). It copies a week's shifts
--   (not the cancelled ones) into another week as DRAFTs, at the same venue
--   times. A draft tells nobody anything and passes no rules yet, so a copy
--   can be adjusted before anybody sees it. A shift already in the target
--   week for the same person, role and start is not copied twice, so running
--   it again is harmless.
--
--   publish_rota_week(org, Monday). It publishes that week's drafts. Each one
--   goes through enforce_shift_rules as a single publish would (certified for
--   the role, employed, not on leave). One that is refused stays a draft and
--   is reported with its reason; the others are published. A week does not
--   stay unpublished because one cook's certificate lapsed.
--
--   The person is told. When a shift of theirs becomes PUBLISHED, or a
--   published shift of theirs moves, they get SHIFT_PUBLISHED. When one is
--   cancelled or given to somebody else, they get SHIFT_WITHDRAWN. The notice
--   goes to the employee (0211), so it reaches the staff portal and not the
--   managers' bell.
--
-- Both functions are invoker: RLS, the section guard and the shift rules
-- apply to whoever calls them, exactly as to a shift written by hand.
-- "Which week" is the venue's week (its time zone), as the rota screen shows
-- it (0148).
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('SHIFT_PUBLISHED', 'PEOPLE', 'A shift published to the person on it (0268).'),
  ('SHIFT_WITHDRAWN', 'PEOPLE', 'A published shift cancelled or given to someone else (0268).')
on conflict (kind) do nothing;

create or replace function public.notify_shift_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  tz text;
  label text;
begin
  select coalesce(o.timezone, 'UTC') into tz from public.organizations o where o.id = new.org_id;
  label := to_char(new.starts_at at time zone tz, 'Dy DD Mon HH24:MI') || ' to '
        || to_char(new.ends_at at time zone tz, 'HH24:MI');

  -- Taken away from whoever had it.
  if tg_op = 'UPDATE' and old.status = 'PUBLISHED' and old.employee_id is not null
     and (new.status <> 'PUBLISHED' or new.employee_id is distinct from old.employee_id) then
    perform public.notify_recipients(old.org_id, 'SHIFT_WITHDRAWN', 'A shift is off your rota',
      'Your shift ' || to_char(old.starts_at at time zone tz, 'Dy DD Mon HH24:MI') || ' is no longer yours.',
      p_employee => old.employee_id, p_entity_type => 'shift', p_entity_id => old.id);
  end if;

  -- Given to (or moved for) whoever has it now.
  if new.status = 'PUBLISHED' and new.employee_id is not null
     and (tg_op = 'INSERT'
          or old.status <> 'PUBLISHED'
          or new.employee_id is distinct from old.employee_id
          or new.starts_at <> old.starts_at or new.ends_at <> old.ends_at) then
    perform public.notify_recipients(new.org_id, 'SHIFT_PUBLISHED',
      case when tg_op = 'UPDATE' and old.status = 'PUBLISHED' and new.employee_id = old.employee_id
           then 'Your shift has moved' else 'You are on the rota' end,
      label || '.', p_employee => new.employee_id, p_entity_type => 'shift', p_entity_id => new.id);
  end if;
  return null;
end $$;

drop trigger if exists shifts_notify on public.shifts;
create trigger shifts_notify after insert or update on public.shifts
  for each row execute function public.notify_shift_change();

create or replace function public.copy_rota_week(p_org uuid, p_from date, p_to date)
returns integer language plpgsql set search_path = '' as $$
declare
  tz text;
  n integer;
begin
  if extract(isodow from p_from) <> 1 or extract(isodow from p_to) <> 1 then
    raise exception 'a rota week starts on a Monday' using errcode = '22023';
  end if;
  if p_from = p_to then
    raise exception 'copy a week into a different week' using errcode = '22023';
  end if;
  -- Said here rather than left to RLS: somebody who cannot read the rota
  -- sees no shifts to copy, and "0 copied" would read as an empty week.
  if not public.can_write_section('PEOPLE', p_org) then
    raise exception 'permission denied: copying the rota needs People write' using errcode = '42501';
  end if;
  select coalesce(o.timezone, 'UTC') into tz from public.organizations o where o.id = p_org;

  insert into public.shifts (org_id, employee_id, department_id, job_role_id, business_unit_id,
                             starts_at, ends_at, break_minutes, status, notes)
  select s.org_id, s.employee_id, s.department_id, s.job_role_id, s.business_unit_id,
         -- Same wall-clock time in the venue, so a clock change between the
         -- weeks does not move a shift by an hour.
         ((s.starts_at at time zone tz) + (p_to - p_from) * interval '1 day') at time zone tz,
         ((s.ends_at at time zone tz) + (p_to - p_from) * interval '1 day') at time zone tz,
         s.break_minutes, 'DRAFT', s.notes
    from public.shifts s
   where s.org_id = p_org
     and s.status <> 'CANCELLED'
     and (s.starts_at at time zone tz)::date between p_from and p_from + 6
     and not exists (
       select 1 from public.shifts t
        where t.org_id = p_org and t.status <> 'CANCELLED'
          and t.employee_id is not distinct from s.employee_id
          and t.job_role_id is not distinct from s.job_role_id
          and t.starts_at = ((s.starts_at at time zone tz) + (p_to - p_from) * interval '1 day') at time zone tz);
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.copy_rota_week(uuid, date, date) from public, anon;
grant execute on function public.copy_rota_week(uuid, date, date) to authenticated;

create or replace function public.publish_rota_week(p_org uuid, p_week date)
returns jsonb language plpgsql set search_path = '' as $$
declare
  tz text;
  s record;
  published integer := 0;
  refused jsonb := '[]'::jsonb;
begin
  if extract(isodow from p_week) <> 1 then
    raise exception 'a rota week starts on a Monday' using errcode = '22023';
  end if;
  if not public.can_write_section('PEOPLE', p_org) then
    raise exception 'permission denied: publishing the rota needs People write' using errcode = '42501';
  end if;
  select coalesce(o.timezone, 'UTC') into tz from public.organizations o where o.id = p_org;

  for s in select id, starts_at from public.shifts
            where org_id = p_org and status = 'DRAFT'
              and (starts_at at time zone tz)::date between p_week and p_week + 6
            order by starts_at loop
    begin
      update public.shifts set status = 'PUBLISHED' where id = s.id;
      published := published + 1;
    exception when others then
      refused := refused || jsonb_build_object('shift_id', s.id, 'starts_at', s.starts_at, 'reason', sqlerrm);
    end;
  end loop;
  return jsonb_build_object('published', published, 'refused', refused);
end $$;
revoke all on function public.publish_rota_week(uuid, date) from public, anon;
grant execute on function public.publish_rota_week(uuid, date) to authenticated;
