-- ---------------------------------------------------------------------------
-- Today is the venue's today: date columns and the housekeeping report
-- ---------------------------------------------------------------------------
-- Two things 0289 left behind.
--
-- 1. housekeeping_report counted days in a state as `current_date - <venue's
--    date of the change>`. current_date is the session's date, and the
--    scheduler that emails the report runs in UTC, so 0289 made that
--    subtraction mix two clocks. Before 08:00 in Bali a room changed this
--    morning read -1 days. Today is now the venue's today too.
--
-- 2. Fifteen date columns default to current_date: the date a delivery was
--    received, a lot came in, a case was opened, an item was found, a meter
--    was read, and so on. A default cannot see the row's venue, so those
--    defaults are UTC's date for any venue whose clock differs. A delivery
--    received at 07:00 in Bali was dated yesterday, and a stock lot's
--    received date drives first-in-first-out.
--    The default is replaced by one trigger that fills a blank date with the
--    venue's today. Its name starts with a0_ so it fires before the other
--    BEFORE INSERT triggers on these tables, some of which read the date. It
--    finds the venue the way set_org_id does when the row has none yet. A
--    date that was given is left alone.
-- ---------------------------------------------------------------------------

create or replace function public.venue_today(p_org uuid) returns date
language sql stable security definer set search_path = ''
as $$ select (now() at time zone public.org_timezone(p_org))::date $$;
grant execute on function public.venue_today(uuid) to authenticated, service_role;

create or replace function public.fill_venue_day() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  col text := tg_argv[0];
  org uuid := coalesce(new.org_id, public.auth_default_org_id());
begin
  if to_jsonb(new) ->> col is null then
    new := jsonb_populate_record(new, jsonb_build_object(col, public.venue_today(org)));
  end if;
  return new;
end $$;

do $$
declare r record;
begin
  for r in
    select c.table_name, c.column_name
      from information_schema.columns c
      join information_schema.tables t using (table_schema, table_name)
     where c.table_schema = 'public' and t.table_type = 'BASE TABLE'
       and c.column_default ilike '%current_date%'
       and exists (select 1 from information_schema.columns o
                    where o.table_schema = 'public' and o.table_name = c.table_name and o.column_name = 'org_id')
  loop
    execute format('alter table public.%I alter column %I drop default', r.table_name, r.column_name);
    execute format('create trigger %I before insert on public.%I for each row execute function public.fill_venue_day(%L)',
                   'a0_' || r.table_name || '_venue_day', r.table_name, r.column_name);
  end loop;
end $$;

CREATE OR REPLACE FUNCTION public.housekeeping_report(p_from date, p_to date)
 RETURNS TABLE(room_id uuid, room_number text, room_type text, floor text, room_state text, occupancy text, days_in_state integer, tasks integer, finished integer, unfinished integer, rejected integer, awaiting_inspection integer, inspections integer, inspections_failed integer, standard_minutes integer, actual_minutes integer, attendants integer, concerns text[])
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  org uuid := public.auth_default_org_id();
begin
  if p_from is null or p_to is null then
    raise exception 'a housekeeping report needs a period'
      using hint = 'Both dates are required: the sheet is filed against them.';
  end if;
  if p_to < p_from then
    raise exception 'the period ends before it begins';
  end if;

  return query
  with task as (
    select t.id, t.room_id, t.status, t.assigned_to,
           t.standard_minutes, t.actual_minutes,
           (t.status in ('DONE', 'INSPECTED')) as is_finished
      from public.housekeeping_tasks t
     where t.org_id = org
       and t.task_date between p_from and p_to
  ),
  insp as (
    select i.task_id, i.passed
      from public.housekeeping_inspections i
      join task on task.id = i.task_id
     where i.org_id = org
  ),
  per_room as (
    select
      t.room_id,
      count(*)::integer as tasks,
      count(*) filter (where t.is_finished)::integer as finished,
      count(*) filter (where t.status in ('PENDING', 'IN_PROGRESS'))::integer
        as unfinished,
      count(*) filter (where t.status = 'REJECTED')::integer as rejected,
      count(*) filter (where t.status = 'DONE')::integer as awaiting,
      /*
       * Minutes over the tasks that recorded an actual — see the header. Not
       * over the finished ones: that would drop every rejected clean, which
       * is the work that cost the most and went the most wrong.
       */
      coalesce(sum(t.standard_minutes)
               filter (where t.actual_minutes is not null), 0)::integer
        as standard,
      coalesce(sum(t.actual_minutes)
               filter (where t.actual_minutes is not null), 0)::integer
        as actual,
      count(distinct t.assigned_to)::integer as attendants
      from task t
     group by t.room_id
  ),
  per_room_insp as (
    select t.room_id,
           count(*)::integer as inspections,
           count(*) filter (where not i.passed)::integer as failed
      from insp i
      join task t on t.id = i.task_id
     group by t.room_id
  )
  select
    r.id,
    r.room_number,
    rt.name,
    r.floor,
    r.state::text,
    r.occupancy::text,
    ((now() at time zone public.org_timezone(r.org_id))::date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)::integer,
    coalesce(pr.tasks, 0), coalesce(pr.finished, 0),
    coalesce(pr.unfinished, 0), coalesce(pr.rejected, 0),
    coalesce(pr.awaiting, 0),
    coalesce(pi.inspections, 0),
    coalesce(pi.failed, 0),
    coalesce(pr.standard, 0), coalesce(pr.actual, 0),
    coalesce(pr.attendants, 0),
    array_remove(array[
      /*
        * Out of service, and for how long. The duration is the part that
        * matters: a room out for two days is maintenance, a room out for
        * five weeks is lost revenue nobody has escalated.
        */
      case when r.state = 'OUT_OF_SERVICE'
           then 'out of service '
             || ((now() at time zone public.org_timezone(r.org_id))::date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)
             || ' days'
             || coalesce(' — ' || nullif(btrim(r.out_of_service_reason), ''), '')
           end,
      case when r.state = 'DIRTY'
            and ((now() at time zone public.org_timezone(r.org_id))::date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date) >= 2
           then 'dirty for '
             || ((now() at time zone public.org_timezone(r.org_id))::date - (r.state_changed_at at time zone public.org_timezone(r.org_id))::date)
             || ' days' end,
      case when coalesce(pi.failed, 0) > 0
           then pi.failed || ' inspection' ||
                case when pi.failed = 1 then '' else 's' end || ' failed' end,
      case when coalesce(pr.rejected, 0) > 0
           then 'sent back to be done again ' || pr.rejected ||
                case when coalesce(pr.rejected, 0) = 1 then ' time' else ' times' end end,
      case when coalesce(pr.awaiting, 0) > 0
           then pr.awaiting || ' clean' ||
                case when coalesce(pr.awaiting, 0) = 1 then '' else 's' end ||
                ' nobody has inspected' end,
      case when coalesce(pr.unfinished, 0) > 0
           then pr.unfinished || ' task' ||
                case when coalesce(pr.unfinished, 0) = 1 then '' else 's' end ||
                ' never finished' end,
      /*
       * A fifth over, and only where there is enough work behind it to mean
       * something. One villa that took twenty minutes longer is a villa; a
       * week of them is a standard time that is wrong or a room that is.
       */
      case when coalesce(pr.standard, 0) >= 60 and coalesce(pr.actual, 0) > pr.standard * 1.2
           then 'took ' ||
                round((pr.actual::numeric / pr.standard - 1) * 100) ||
                '% longer than the time allowed' end
    ], null)
    from public.rooms r
    left join public.room_types rt on rt.id = r.room_type_id
    left join per_room pr on pr.room_id = r.id
    left join per_room_insp pi on pi.room_id = r.id
   where r.org_id = org
     and (pr.room_id is not null or r.state = 'OUT_OF_SERVICE')

  union all

  -- Work against a place rather than a room: public areas, linen, corridors.
  select
    null, null, null, null, null, null, null,
    pr.tasks, pr.finished, pr.unfinished, pr.rejected, pr.awaiting,
    coalesce(pi.inspections, 0), coalesce(pi.failed, 0),
    pr.standard, pr.actual, pr.attendants,
    array_remove(array[
      'not a room — public areas and linen',
      /*
       * Public-area work is inspectable like any other task — 0056 puts no
       * room in the way of it — so a pile of it sitting in DONE means the
       * same here as it does upstairs. Without this the column reads seven
       * and nothing on the row says what seven is.
       */
      case when coalesce(pr.awaiting, 0) > 0
           then pr.awaiting || ' finished, none of them inspected' end,
      case when coalesce(pr.unfinished, 0) > 0
           then pr.unfinished || ' task' ||
                case when coalesce(pr.unfinished, 0) = 1 then '' else 's' end ||
                ' never finished' end,
      case when coalesce(pi.failed, 0) > 0
           then pi.failed || ' inspection' ||
                case when pi.failed = 1 then '' else 's' end || ' failed' end
    ], null)
    from per_room pr
    left join per_room_insp pi on pi.room_id is null
   where pr.room_id is null

  order by 14 desc, 11 desc, 2 nulls last;
end $function$;
