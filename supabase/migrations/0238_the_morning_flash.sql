-- ---------------------------------------------------------------------------
-- INS-005 + LOG-009: the morning flash, with yesterday's log in it
-- ---------------------------------------------------------------------------
-- A third scheduled report (0155), "flash": yesterday's sales, covers,
-- labour and waste for the venue as a whole and by outlet, then the daily
-- log as submitted. It goes out the way every scheduled report does: kept as
-- a run, rendered as the person who scheduled it (so it shows what they may
-- see and nothing more), raised as REPORT_READY, and delivered by email when
-- the venue's email channel has its keys (P7.2), in the app until then.
--
-- Unlike the other two, the figures are in the notice's body as well as the
-- CSV: a flash is read on a phone at seven in the morning, not downloaded.
--
-- How it was added without restating 0155's renderer: the old
-- render_report_csv is renamed and the new one handles 'flash' and hands
-- everything else to it. The runner is restated, because its subject line
-- named the two reports by hand; it is copied from the live definition and
-- changed in three places, each marked, and test 163 runs it end to end.
--
-- The log is in only if the reader may read the daily log, and only once it
-- is submitted: a draft is still being written, and sending it to the owner
-- would put words in the duty manager's mouth.
-- ---------------------------------------------------------------------------

alter table public.report_schedules drop constraint report_schedules_report_key_check;
alter table public.report_schedules add constraint report_schedules_report_key_check
  check (report_key in ('profit', 'labour', 'flash'));

create or replace function public.report_title(p_key text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_key when 'profit' then 'Profit by outlet'
                    when 'labour' then 'Labour against revenue'
                    when 'flash' then 'Morning flash'
                    else p_key end;
$$;

-- The digest is the database's own (0202) and is not granted to anyone, so
-- this asks the reader's question first: may this person read the log?
create or replace function public.daily_log_digest_for_reader(p_org uuid, p_on date)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  lg uuid;
begin
  if not public.can_read_section('DAILY_LOG', p_org) then
    return 'Daily log: not shown to you.';
  end if;
  select id into lg from public.daily_logs
   where org_id = p_org and on_date = p_on and status = 'SUBMITTED'
   order by version desc limit 1;
  if lg is null then
    return 'Daily log: nobody submitted one for ' || to_char(p_on, 'FMDay DD Mon') || '.';
  end if;
  return 'Daily log' || e'\n' || public.daily_log_digest(lg);
end;
$$;
revoke all on function public.daily_log_digest_for_reader(uuid, date) from public, anon;
grant execute on function public.daily_log_digest_for_reader(uuid, date) to authenticated;

-- The figures for one day, as text, read through the same gated view as the
-- profit report (unit_profit_daily gates labour and goods on the reader).
create or replace function public.flash_text(p_org uuid, p_on date)
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  t record;
  per_unit text;
  cur text;
begin
  select coalesce(o.currency_code, '') into cur from public.organizations o where o.id = p_org;
  select round(sum(revenue_net), 2) as net, sum(covers) as covers,
         round(sum(labour_cost), 2) as labour, round(sum(waste_cost), 2) as waste,
         count(*) as units
    into t
    from public.unit_profit_daily where org_id = p_org and on_date = p_on;
  select string_agg(format('%s: %s %s net, %s covers, labour %s%s, waste %s',
           u.unit_name, cur, coalesce(round(u.revenue_net, 2)::text, '0'), coalesce(u.covers::text, '0'),
           coalesce(round(u.labour_cost, 2)::text, 'not shown'),
           case when u.revenue_net > 0 and u.labour_cost is not null
                then format(' (%s %%)', round(100 * u.labour_cost / u.revenue_net, 1)) else '' end,
           coalesce(round(u.waste_cost, 2)::text, 'not shown')), e'\n' order by u.unit_name)
    into per_unit
    from public.unit_profit_daily u where u.org_id = p_org and u.on_date = p_on;
  return concat_ws(e'\n',
    format('%s, %s', public.report_title('flash'), to_char(p_on, 'FMDay DD Mon YYYY')),
    case when coalesce(t.units, 0) = 0 then 'No takings recorded for the day.'
         else format('Sales %s %s net, %s covers, labour %s%s, waste %s.',
           cur, coalesce(t.net::text, '0'), coalesce(t.covers::text, '0'),
           coalesce(t.labour::text, 'not shown'),
           case when t.net > 0 and t.labour is not null then format(' (%s %% of sales)', round(100 * t.labour / t.net, 1)) else '' end,
           coalesce(t.waste::text, 'not shown')) end,
    per_unit,
    '',
    public.daily_log_digest_for_reader(p_org, p_on));
end;
$$;
revoke all on function public.flash_text(uuid, date) from public, anon;
grant execute on function public.flash_text(uuid, date) to authenticated;

alter function public.render_report_csv(text, uuid, date, date) rename to render_report_csv_0155;
-- Still callable by a signed-in person, as it was: the gates are in the views
-- it reads, not in who may call it.
revoke all on function public.render_report_csv_0155(text, uuid, date, date) from public, anon;
grant execute on function public.render_report_csv_0155(text, uuid, date, date) to authenticated;

create or replace function public.render_report_csv(
  p_report text, p_org uuid, p_from date, p_to date, out csv text, out row_count integer)
language plpgsql stable
set search_path = ''
as $$
begin
  if p_report <> 'flash' then
    select r.csv, r.row_count into csv, row_count from public.render_report_csv_0155(p_report, p_org, p_from, p_to) r;
    return;
  end if;
  -- The flash's CSV is the profit report's rows for the day with the text
  -- (including the log) after them, so a spreadsheet copy is complete too.
  select r.csv, r.row_count into csv, row_count from public.render_report_csv_0155('profit', p_org, p_from, p_to) r;
  csv := replace(csv, '"Profit by outlet"', '"Morning flash"');
  csv := replace(csv, 'Profit by outlet', 'Morning flash');
  csv := csv || e'\n\n' || public.csv_field(public.flash_text(p_org, p_to));
end $$;
revoke all on function public.render_report_csv(text, uuid, date, date) from public, anon;
grant execute on function public.render_report_csv(text, uuid, date, date) to authenticated;

-- Restated from the live definition (0155). Changed: the flash text is
-- rendered as the author beside the CSV; the subject comes from
-- report_title(); the flash text leads the body.
CREATE OR REPLACE FUNCTION public.run_due_report_schedules(p_now timestamp with time zone DEFAULT now())
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  s record;
  tz text;
  member_role public.org_role;
  per record;
  rendered record;
  run_id uuid;
  flash text;
  ran integer := 0;
begin
  for s in
    select * from public.report_schedules
     where enabled and next_run_at <= p_now
     order by next_run_at
     for update skip locked
  loop
    select coalesce(o.timezone, 'UTC') into tz from public.organizations o where o.id = s.org_id;
    select * into per from public.report_period(s.cadence, (p_now at time zone tz)::date);
    select m.role into member_role from public.organization_members m
     where m.organization_id = s.org_id and m.user_id = s.created_by;

    if member_role is null then
      insert into public.report_runs (org_id, schedule_id, report_key, period_from, period_to, status, reason)
      values (s.org_id, s.id, s.report_key, per.period_from, per.period_to, 'SKIPPED',
              s.created_by_email || ' is no longer a member of this venue; the schedule is switched off');
      update public.report_schedules set enabled = false, last_run_at = p_now where id = s.id;
      ran := ran + 1;
      continue;
    end if;

    perform set_config('request.jwt.claims',
      json_build_object('sub', s.created_by, 'email', s.created_by_email, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    select * into rendered from public.render_report_csv(s.report_key, s.org_id, per.period_from, per.period_to);
    flash := case when s.report_key = 'flash' then public.flash_text(s.org_id, per.period_to) end;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);

    insert into public.report_runs (org_id, schedule_id, report_key, period_from, period_to, status, row_count, csv)
    values (s.org_id, s.id, s.report_key, per.period_from, per.period_to, 'RENDERED', rendered.row_count, rendered.csv)
    returning id into run_id;

    insert into public.notifications (org_id, kind, subject, body, audience_role, entity_type, entity_id)
    values (s.org_id, 'REPORT_READY',
            public.report_title(s.report_key)
              || ', ' || per.period_from || ' to ' || per.period_to,
            concat_ws(e'\n\n', flash,
              'Scheduled by ' || s.created_by_email || '. Open Reports → Schedules to download it.'),
            member_role, 'report_run', run_id);

    update public.report_schedules
       set last_run_at = p_now,
           next_run_at = public.report_next_run(s.cadence, s.weekday, s.day_of_month, s.at_hour, tz, p_now)
     where id = s.id;
    ran := ran + 1;
  end loop;
  return ran;
end $function$;

revoke all on function public.run_due_report_schedules(timestamptz) from public, anon, authenticated;
