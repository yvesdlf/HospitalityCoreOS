-- ---------------------------------------------------------------------------
-- HAC-005: a cooling stage nobody read in time is a breach
-- ---------------------------------------------------------------------------
-- 0100 judges each reading against the clock, so a late reading or a warm
-- one breaches. A reading that never came breached nothing. Tried (122,
-- watched failing): a batch started seven hours ago with a two-hour reading
-- and no six-hour reading finished clean, with nothing to explain. That is
-- the failure an inspector looks for first, because it is what a cooling log
-- looks like when nobody was watching.
--
-- cooling_status says, for each batch, which reading is next, when it is
-- due and whether it is overdue, from the venue's own limits (0100's
-- parameters). The screen counts down to it; the database decides it.
--
-- Finishing a batch that has no in-limit final reading is a breach: either
-- a stage was missed, or it was taken off before it got cold enough. The
-- breach detail says which, and 0100's rule then requires a corrective
-- action before the finish is saved.
--
-- Also: started_by_email and read_by_email were whatever the client sent.
-- They are the signed-in person now (AGENTS.md section 4: a record says who).
-- ---------------------------------------------------------------------------

create or replace function public.cooling_stage_hours(p_org uuid, p_stage public.cooling_stage)
returns numeric
language sql
stable
security definer
set search_path to ''
as $$
  -- Hours from the start by which a stage's reading is due; the second stage
  -- runs on from the first, as assess_cooling_reading() (0100) counts it.
  select case p_stage
    when 'TWO_HOUR' then coalesce(s1.value, 2)
    when 'SIX_HOUR' then coalesce(s1.value, 2) + coalesce(s2.value, 4)
  end
  from (select 1) x
  left join public.venue_parameters s1 on s1.org_id = p_org and s1.code = 'COOLING_STAGE_1_HOURS'
  left join public.venue_parameters s2 on s2.org_id = p_org and s2.code = 'COOLING_STAGE_2_HOURS'
$$;
revoke all on function public.cooling_stage_hours(uuid, public.cooling_stage) from public, anon;
grant execute on function public.cooling_stage_hours(uuid, public.cooling_stage) to authenticated;

create or replace view public.cooling_status with (security_invoker = true) as
select l.id as cooling_log_id,
       l.org_id,
       l.product_description,
       l.start_temperature_c,
       l.started_at,
       l.started_by_email,
       l.finished_at,
       n.next_stage,
       case when n.next_stage is null then null
            else l.started_at + make_interval(secs => public.cooling_stage_hours(l.org_id, n.next_stage) * 3600)
       end as next_due_at,
       coalesce(n.next_stage is not null and l.finished_at is null
                and now() > l.started_at + make_interval(secs => public.cooling_stage_hours(l.org_id, n.next_stage) * 3600),
                false) as overdue,
       (select r.temperature_c from public.cooling_readings r
         where r.cooling_log_id = l.id order by r.read_at desc limit 1) as last_temperature_c,
       l.breach
       or coalesce(n.next_stage is not null and l.finished_at is null
                   and now() > l.started_at + make_interval(secs => public.cooling_stage_hours(l.org_id, n.next_stage) * 3600),
                   false) as breach,
       l.breach_detail,
       l.corrective_action
  from public.cooling_logs l
  cross join lateral (
    select case
      when not exists (select 1 from public.cooling_readings r where r.cooling_log_id = l.id and r.stage = 'TWO_HOUR')
        then 'TWO_HOUR'::public.cooling_stage
      when not exists (select 1 from public.cooling_readings r where r.cooling_log_id = l.id and r.stage = 'SIX_HOUR')
        then 'SIX_HOUR'::public.cooling_stage
    end as next_stage
  ) n;

grant select on public.cooling_status to authenticated;

-- ── finishing ───────────────────────────────────────────────────────────────

create or replace function public.finish_cooling()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  missing public.cooling_stage;
  final_ok boolean;
begin
  if tg_op = 'INSERT' then
    if auth.uid() is not null then
      new.started_by_email := coalesce(lower(auth.jwt() ->> 'email'), new.started_by_email);
    end if;
    return new;
  end if;

  if old.finished_at is not null or new.finished_at is null then
    return new;
  end if;

  select s.stage into missing
    from unnest(array['TWO_HOUR', 'SIX_HOUR']::public.cooling_stage[]) with ordinality s(stage, ord)
   where not exists (select 1 from public.cooling_readings r where r.cooling_log_id = new.id and r.stage = s.stage)
   order by s.ord limit 1;
  select coalesce(bool_and(r.within_limit), false) into final_ok
    from public.cooling_readings r where r.cooling_log_id = new.id and r.stage = 'SIX_HOUR';

  if missing is not null and now() > new.started_at
       + make_interval(secs => public.cooling_stage_hours(new.org_id, missing) * 3600) then
    new.breach := true;
    new.breach_detail := coalesce(new.breach_detail || '; ', '')
      || format('No %s reading was taken by %s.',
                case missing when 'TWO_HOUR' then 'two-hour' else 'six-hour' end,
                to_char(new.started_at + make_interval(secs => public.cooling_stage_hours(new.org_id, missing) * 3600),
                        'YYYY-MM-DD HH24:MI'));
  elsif not final_ok then
    new.breach := true;
    new.breach_detail := coalesce(new.breach_detail || '; ', '')
      || 'Finished before a final reading within the limit.';
  end if;
  return new;
end $$;

revoke all on function public.finish_cooling() from public, anon, authenticated;

-- "aa" so it runs before cooling_logs_breach (0100), which requires the
-- corrective action for the breach this may have just found.
create trigger cooling_logs_aa_finish before insert or update on public.cooling_logs
  for each row execute function public.finish_cooling();

create or replace function public.cooling_reading_says_who()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
begin
  if auth.uid() is not null then
    new.read_by_email := coalesce(lower(auth.jwt() ->> 'email'), new.read_by_email);
  end if;
  return new;
end $$;
revoke all on function public.cooling_reading_says_who() from public, anon, authenticated;
create trigger cooling_readings_says_who before insert on public.cooling_readings
  for each row execute function public.cooling_reading_says_who();
