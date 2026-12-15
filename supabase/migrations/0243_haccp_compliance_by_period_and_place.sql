-- ---------------------------------------------------------------------------
-- HAC-008: how much of the HACCP schedule was kept, by period and place
-- ---------------------------------------------------------------------------
-- Compliance here is the share of checks that fell due in the period and
-- were done by their deadline. The pieces are counted apart because they
-- mean different things to an inspector:
--   on time   done by the deadline;
--   late      done, after it (the record exists; it was not timely);
--   missed    never done, deadline passed;
--   not yet   deadline still ahead: left out of the percentage, since a
--             check that cannot yet be late is neither kept nor broken.
-- Breaches are records whose reading was outside its limits. A breach with
-- a corrective action is still a breach; the count is of what happened.
--
-- "Place" is the business unit the form belongs to; a form for the whole
-- venue reports under the venue. Records carry a free-text location too,
-- but tasks do not, and a percentage needs both sides counted the same way.
--
-- Security invoker: it reads haccp_tasks and haccp_records with the
-- caller's own Hygiene rights, so it shows exactly what the Hygiene screen
-- would.
-- ---------------------------------------------------------------------------

create or replace function public.haccp_compliance(p_org uuid, p_from date, p_to date, p_grain text default 'WEEK')
returns table (
  period_start date, business_unit_id uuid, place text,
  due integer, on_time integer, late integer, missed integer, not_yet integer, breaches integer,
  compliance_percent numeric)
language sql
stable
security invoker
set search_path = ''
as $$
  with t as (
    select date_trunc(case p_grain when 'DAY' then 'day' when 'MONTH' then 'month' else 'week' end,
                      s.covers_date)::date as period_start,
           f.business_unit_id,
           s.status, s.late, r.breach
      from public.haccp_task_status s
      join public.haccp_forms f on f.id = s.form_id
      left join public.haccp_records r on r.id = s.record_id
     where s.org_id = p_org and s.covers_date between p_from and p_to
  )
  select t.period_start, t.business_unit_id,
         coalesce(bu.name, 'Whole venue') as place,
         (count(*) filter (where t.status <> 'DUE'))::integer as due,
         (count(*) filter (where t.status = 'DONE' and not t.late))::integer as on_time,
         (count(*) filter (where t.status = 'DONE' and t.late))::integer as late,
         (count(*) filter (where t.status = 'MISSED'))::integer as missed,
         (count(*) filter (where t.status = 'DUE'))::integer as not_yet,
         (count(*) filter (where coalesce(t.breach, false)))::integer as breaches,
         case when count(*) filter (where t.status <> 'DUE') = 0 then null
              else round(100.0 * count(*) filter (where t.status = 'DONE' and not t.late)
                         / count(*) filter (where t.status <> 'DUE'), 1) end as compliance_percent
    from t
    left join public.business_units bu on bu.id = t.business_unit_id
   group by t.period_start, t.business_unit_id, bu.name
   order by t.period_start, place;
$$;

revoke all on function public.haccp_compliance(uuid, date, date, text) from public, anon;
grant execute on function public.haccp_compliance(uuid, date, date, text) to authenticated;
