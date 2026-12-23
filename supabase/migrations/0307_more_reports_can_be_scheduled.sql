-- ---------------------------------------------------------------------------
-- More reports can be scheduled (INS-008)
-- ---------------------------------------------------------------------------
-- 0155 scheduled two reports, profit and labour, and 0238 added the flash.
-- Each had a CSV renderer written by hand, which is why the list stopped at
-- three. The other reports on the Reports page are database functions that
-- take a period and return rows. So one renderer can draw any of them: it
-- calls the function as the person who made the schedule, and writes its
-- columns in their declared order. Ids are left out, because a spreadsheet
-- reader has no use for them. A text cell that begins with =, +, @ or a tab
-- gets a leading apostrophe, so a spreadsheet does not run it as a formula
-- (CWE-1236).
--
-- report_catalogue() lists the reports and the section each needs. A
-- schedule may be made only for a report whose section its maker can read.
-- 0155 required Pay for every schedule, which was right while every
-- scheduled report was a pay report. The rows themselves are still whatever
-- the maker may see, because the functions read under their access, and a
-- run is visible only to its maker and admins (0155).
--
-- Those functions find the venue with auth_default_org_id(), which is the
-- maker's chosen venue, not necessarily the schedule's. A transaction-local
-- setting, hcos.report_org, now comes first in that function, and is used
-- only when the caller is a member of that venue. The renderer sets it to
-- the schedule's venue. A member can already choose any of their venues, so
-- this setting grants nothing new.
-- ---------------------------------------------------------------------------

create or replace function public.report_catalogue()
returns table (report_key text, title text, fn text, section text)
language sql immutable set search_path = '' as $$
  values
    ('profit',         'Profit by outlet',             null,                  'PAY'),
    ('labour',         'Labour against revenue',       null,                  'PAY'),
    ('flash',          'Morning flash',                null,                  'PAY'),
    ('summary',        'Financial summary',            'financial_summary',   'PAY'),
    ('productivity',   'Labour productivity',          'labour_productivity', 'PAY'),
    ('payroll',        'Payroll',                      'payroll_report',      'PAY'),
    ('sales_channels', 'Sales by channel',             'sales_by_channel',    'REVENUE'),
    ('sales_weekday',  'Sales by weekday',             'sales_by_weekday',    'REVENUE'),
    ('maintenance',    'Maintenance by asset',         'maintenance_report',  'MAINTENANCE'),
    ('housekeeping',   'Housekeeping by room',         'housekeeping_report', 'HOUSEKEEPING'),
    ('production',     'Production',                   'production_report',   'PRODUCTION'),
    ('traceability',   'Traceability (lots received)', 'traceability_report', 'INVENTORY'),
    ('handover',       'Handover coverage',            'handover_report',     'HANDOVER'),
    ('hr_cases',       'HR cases',                     'hr_cases_report',     'PEOPLE'),
    ('requests',       'Requests by type',             'requests_report',     null)
$$;
grant execute on function public.report_catalogue() to authenticated;

create or replace function public.report_title(p_key text) returns text
language sql immutable set search_path = '' as $$
  select coalesce((select c.title from public.report_catalogue() c where c.report_key = p_key), p_key);
$$;

alter table public.report_schedules drop constraint if exists report_schedules_report_key_check;
alter table public.report_schedules add constraint report_schedules_report_key_check
  check (report_key in ('profit','labour','flash','summary','productivity','payroll','sales_channels','sales_weekday','maintenance','housekeeping','production','traceability','handover','hr_cases','requests'));  -- the keys of report_catalogue(); a test keeps them in step

drop policy if exists report_schedules_insert on public.report_schedules;
create policy report_schedules_insert on public.report_schedules for insert to authenticated
  with check (
    created_by = auth.uid()
    and org_id in (select public.auth_org_ids())
    and exists (select 1 from public.report_catalogue() c
                 where c.report_key = report_schedules.report_key
                   and (c.section is null or public.can_read_section(c.section, report_schedules.org_id))));

-- Restated from the live definition with the first branch added.
CREATE OR REPLACE FUNCTION public.auth_default_org_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(
    -- 0307: a scheduled report names its venue; honoured only for a member.
    (select m.organization_id
       from public.organization_members m
      where m.user_id = (select auth.uid())
        and m.organization_id::text = nullif(current_setting('hcos.report_org', true), '')),

    (select p.active_org_id
       from public.member_preferences p
       join public.organization_members m
         on m.organization_id = p.active_org_id
        and m.user_id = p.user_id
      where p.user_id = (select auth.uid())),

    -- Unchanged: what somebody who has never chosen has always been given.
    (select m.organization_id
       from public.organization_members m
      where m.user_id = (select auth.uid())
      order by
        (exists (
          select 1 from public.organization_invitations i
           where i.organization_id = m.organization_id
             and i.accepted_by = m.user_id
        )) desc,
        (select count(*) from public.organization_members m2
          where m2.organization_id = m.organization_id) desc,
        m.created_at
      limit 1)
  );
$function$;

/*
 * Any catalogue report with a function, drawn as CSV. Volatile because it
 * sets hcos.report_org for the call; it puts the setting back before
 * returning.
 */
create or replace function public.render_report_csv_generic(p_report text, p_org uuid, p_from date, p_to date,
                                                            out csv text, out row_count integer)
returns record language plpgsql volatile set search_path = '' as $$
declare
  c record;
  cols text[];
  rows jsonb;
  head text;
  body text;
  venue text;
  was text := current_setting('hcos.report_org', true);
begin
  select * into c from public.report_catalogue() k where k.report_key = p_report and k.fn is not null;
  if c.report_key is null then
    raise exception 'no such report: %', p_report;
  end if;
  if not (p_org in (select public.auth_org_ids())) then
    raise exception 'not a member of that venue' using errcode = '42501';
  end if;

  select array_agg(a.n order by a.i) into cols
    from pg_proc pr,
         unnest(pr.proargnames, pr.proargmodes, pr.proallargtypes) with ordinality a(n, m, t, i)
   where pr.oid = ('public.' || c.fn || '(date, date)')::regprocedure
     and a.m = 't' and a.t <> 'uuid'::regtype and a.n !~ '_id$';

  perform set_config('hcos.report_org', p_org::text, true);
  execute format('select coalesce(jsonb_agg(to_jsonb(r)), ''[]''::jsonb) from public.%I($1, $2) r', c.fn)
     into rows using p_from, p_to;
  perform set_config('hcos.report_org', coalesce(was, ''), true);

  select string_agg(public.csv_field(initcap(replace(x, '_', ' '))), ',' order by xi) into head
    from unnest(cols) with ordinality u(x, xi);
  select string_agg(
           (select string_agg(
                     case jsonb_typeof(e -> x)
                       when 'null' then ''
                       when 'array' then public.csv_field((select string_agg(v, '; ') from jsonb_array_elements_text(e -> x) v))
                       when 'string' then public.csv_field(case when (e ->> x) ~ '^[=+@\t]' then '''' || (e ->> x) else e ->> x end)
                       else coalesce(e ->> x, '')
                     end, ',' order by xi)
              from unnest(cols) with ordinality u(x, xi)),
           e'\n' order by ei),
         count(*)
    into body, row_count
    from jsonb_array_elements(rows) with ordinality j(e, ei);

  select o.name into venue from public.organizations o where o.id = p_org;
  csv := concat_ws(e'\n',
    public.csv_field(c.title),
    'Venue,' || public.csv_field(venue),
    'Period,' || p_from || ' to ' || p_to,
    'Produced,' || to_char(now() at time zone 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC for '
                || public.csv_field(coalesce(auth.jwt() ->> 'email', 'nobody')),
    'Note,' || public.csv_field('Rows are those this person may see.'),
    '',
    head,
    body);
  row_count := coalesce(row_count, 0);
end $$;
revoke all on function public.render_report_csv_generic(text, uuid, date, date) from public, anon;
grant execute on function public.render_report_csv_generic(text, uuid, date, date) to authenticated;

-- 0238's dispatcher, with the catalogue reports sent to the generic renderer.
create or replace function public.render_report_csv(p_report text, p_org uuid, p_from date, p_to date,
                                                    out csv text, out row_count integer)
returns record language plpgsql volatile set search_path = '' as $$
begin
  if p_report in ('profit', 'labour') then
    select r.csv, r.row_count into csv, row_count from public.render_report_csv_0155(p_report, p_org, p_from, p_to) r;
    return;
  end if;
  if p_report <> 'flash' then
    select r.csv, r.row_count into csv, row_count from public.render_report_csv_generic(p_report, p_org, p_from, p_to) r;
    return;
  end if;
  -- The flash's CSV is the profit report's rows for the day with the text
  -- (including the log) after them, so a spreadsheet copy is complete too.
  select r.csv, r.row_count into csv, row_count from public.render_report_csv_0155('profit', p_org, p_from, p_to) r;
  csv := replace(csv, '"Profit by outlet"', '"Morning flash"');
  csv := replace(csv, 'Profit by outlet', 'Morning flash');
  csv := csv || e'\n\n' || public.csv_field(public.flash_text(p_org, p_to));
end $$;
