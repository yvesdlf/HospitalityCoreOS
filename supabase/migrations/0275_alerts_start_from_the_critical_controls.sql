-- ---------------------------------------------------------------------------
-- INS-007 follow-up: every venue starts with alerts on its critical controls
-- ---------------------------------------------------------------------------
-- yves, 2026-12-18, on PR 99: "base the alert metrics on the critical
-- control of the HACCP as default which can be adjusted by the user".
--
-- Three food-safety figures join the business ones, each counted over the
-- HACCP forms marked as critical control points (is_ccp), for the day:
--   CCP_BREACHES            readings outside a critical limit
--   CCP_CHECKS_MISSED       critical checks due that day and never done
--   CCP_COMPLIANCE_PERCENT  critical checks done, as a share of those due
-- They are behind Hygiene, not Pay: somebody who keeps the fridge log can
-- set and see them without seeing the payroll.
--
-- Every venue gets three venue-wide rules, decided on yves's behalf: any
-- breach (above 0), any missed check (above 0), compliance below 95 %. A
-- venue rule has no author (created_by null); anybody with Hygiene write can
-- change its threshold, switch it off or delete it, and the field audit
-- keeps who changed what and when. It is evaluated by the server, and its
-- notice goes to everybody who reads Hygiene rather than one person.
-- Personal rules work as before.
--
-- The critical limits themselves (75 °C core, 5 °C chiller) are the forms'
-- own min and max, already editable on the HACCP forms; this does not copy
-- them, it counts what they flag, so a changed limit is followed at once.
--
-- Data model change (created_by nullable, three metrics): awaiting yves's
-- sign-off.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('CCP_ALERT', 'HYGIENE', 'A critical control figure crossed a venue threshold (0275).')
on conflict (kind) do nothing;

alter table public.metric_alert_rules drop constraint if exists metric_alert_rules_metric_check;
alter table public.metric_alert_rules add constraint metric_alert_rules_metric_check
  check (metric in ('NET_SALES', 'COVERS', 'LABOUR_PERCENT', 'FOOD_COST_PERCENT', 'WASTE_COST', 'GROSS_PROFIT_PERCENT',
                    'CCP_BREACHES', 'CCP_CHECKS_MISSED', 'CCP_COMPLIANCE_PERCENT'));
alter table public.metric_alert_rules alter column created_by drop not null,
                                      alter column created_by_email drop not null;
-- A venue rule is on a food-safety figure; a business figure stays personal.
alter table public.metric_alert_rules drop constraint if exists metric_alert_rules_venue_rule_is_ccp;
alter table public.metric_alert_rules add constraint metric_alert_rules_venue_rule_is_ccp
  check (created_by is not null or metric like 'CCP\_%');

create or replace function public.metric_section(p_metric text)
returns text language sql immutable set search_path = '' as $$
  select case when p_metric like 'CCP\_%' then 'HYGIENE' else 'PAY' end;
$$;
grant execute on function public.metric_section(text) to authenticated;

drop policy if exists metric_alert_rules_read on public.metric_alert_rules;
drop policy if exists metric_alert_rules_insert on public.metric_alert_rules;
drop policy if exists metric_alert_rules_update on public.metric_alert_rules;
drop policy if exists metric_alert_rules_delete on public.metric_alert_rules;
create policy metric_alert_rules_read on public.metric_alert_rules for select to authenticated
  using (public.can_read_section(public.metric_section(metric), org_id));
create policy metric_alert_rules_insert on public.metric_alert_rules for insert to authenticated
  with check (created_by = auth.uid() and org_id in (select public.auth_org_ids())
              and public.can_read_section(public.metric_section(metric), org_id));
-- Own rules as before; a venue rule by anybody with Hygiene write.
create policy metric_alert_rules_update on public.metric_alert_rules for update to authenticated
  using (created_by = auth.uid() or (created_by is null and public.can_write_section('HYGIENE', org_id)))
  with check ((created_by = auth.uid() and public.can_read_section(public.metric_section(metric), org_id))
              or (created_by is null and public.can_write_section('HYGIENE', org_id)));
create policy metric_alert_rules_delete on public.metric_alert_rules for delete to authenticated
  using (created_by = auth.uid() or (created_by is null and public.can_write_section('HYGIENE', org_id)));

-- Events read as their rule does.
drop policy if exists metric_alert_events_read on public.metric_alert_events;
create policy metric_alert_events_read on public.metric_alert_events for select to authenticated
  using (exists (select 1 from public.metric_alert_rules r where r.id = rule_id));

-- A venue rule's metric and venue stay put; its threshold and switch move.
create or replace function public.metric_alert_rules_same_org()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.business_unit_id is not null
     and not exists (select 1 from public.business_units b where b.id = new.business_unit_id and b.org_id = new.org_id) then
    raise exception 'that outlet belongs to another organisation' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and (new.created_by is distinct from old.created_by or new.org_id is distinct from old.org_id) then
    raise exception 'a rule stays with the venue and the person who set it' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and old.created_by is null and new.metric is distinct from old.metric then
    raise exception 'a venue rule keeps its figure; add another rule for a different one' using errcode = '42501';
  end if;
  return new;
end;
$$;

insert into public.audited_tables (table_name, read_section, because)
values ('metric_alert_rules', 'HYGIENE', 'Raising or switching off a venue''s food-safety alert decides whether anybody hears about a breach.')
on conflict (table_name) do nothing;
insert into public.audited_fields (table_name, column_name) values
  ('metric_alert_rules', 'threshold'), ('metric_alert_rules', 'comparator'), ('metric_alert_rules', 'enabled')
on conflict do nothing;
select public.install_field_audit();

-- The day's figure, as the caller can see it. Null when there is no figure.
create or replace function public.metric_value(p_org uuid, p_unit uuid, p_metric text, p_on date)
returns numeric
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  due integer;
  done integer;
  v numeric;
begin
  if p_metric like 'CCP\_%' then
    select count(*), count(*) filter (where t.record_id is not null)
      into due, done
      from public.haccp_tasks t join public.haccp_forms f on f.id = t.form_id
     where t.org_id = p_org and t.covers_date = p_on and f.is_ccp
       and (p_unit is null or f.business_unit_id is null or f.business_unit_id = p_unit);
    if p_metric = 'CCP_BREACHES' then
      select count(*) into v
        from public.haccp_records r join public.haccp_forms f on f.id = r.form_id
       where r.org_id = p_org and r.covers_date = p_on and f.is_ccp and r.breach
         and (p_unit is null or f.business_unit_id is null or f.business_unit_id = p_unit);
      return v;
    elsif p_metric = 'CCP_CHECKS_MISSED' then
      -- Only checks whose time has passed: a 6 pm check is not missed at noon.
      select count(*) into v
        from public.haccp_tasks t join public.haccp_forms f on f.id = t.form_id
       where t.org_id = p_org and t.covers_date = p_on and f.is_ccp and t.record_id is null and t.due_at < now()
         and (p_unit is null or f.business_unit_id is null or f.business_unit_id = p_unit);
      return v;
    else
      -- No critical checks due is no figure, not 100 %.
      return case when due > 0 then round(100.0 * done / due, 1) end;
    end if;
  end if;

  select case when d.n = 0 then null else
    case p_metric
      when 'NET_SALES' then round(d.net, 2)
      when 'COVERS' then d.covers
      when 'WASTE_COST' then round(d.waste, 2)
      when 'LABOUR_PERCENT' then case when d.net > 0 and d.labour is not null then round(100 * d.labour / d.net, 1) end
      when 'FOOD_COST_PERCENT' then case when d.net > 0 and d.goods is not null then round(100 * d.goods / d.net, 1) end
      when 'GROSS_PROFIT_PERCENT' then case when d.net > 0 then round(100 * d.gp / d.net, 1) end
    end end
    into v
    from (select sum(revenue_net) as net, sum(covers) as covers, sum(labour_cost) as labour,
                 sum(goods_cost) as goods, sum(waste_cost) as waste, sum(gross_profit) as gp, count(*) as n
            from public.unit_profit_daily
           where org_id = p_org and on_date = p_on and (p_unit is null or business_unit_id = p_unit)) d;
  return v;
end $$;

create or replace function public.metric_label(p_metric text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_metric
    when 'NET_SALES' then 'Net sales' when 'COVERS' then 'Covers'
    when 'LABOUR_PERCENT' then 'Labour % of sales' when 'FOOD_COST_PERCENT' then 'Food cost % of sales'
    when 'WASTE_COST' then 'Waste' when 'GROSS_PROFIT_PERCENT' then 'Gross profit %'
    when 'CCP_BREACHES' then 'Critical limit breaches' when 'CCP_CHECKS_MISSED' then 'Critical checks missed'
    when 'CCP_COMPLIANCE_PERCENT' then 'Critical checks done %' else p_metric end;
$$;

create or replace function public.evaluate_metric_alerts(p_now timestamptz default now(), p_on date default null)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  r record;
  day date;
  v numeric;
  crossed boolean;
  ev uuid;
  raised integer := 0;
  place text;
begin
  for r in select * from public.metric_alert_rules where enabled order by created_at for update skip locked loop
    if r.created_by is not null
       and not exists (select 1 from public.organization_members m where m.organization_id = r.org_id and m.user_id = r.created_by) then
      update public.metric_alert_rules set enabled = false where id = r.id;
      continue;
    end if;
    select coalesce(p_on, ((p_now at time zone coalesce(o.timezone, 'UTC'))::date - 1)) into day
      from public.organizations o where o.id = r.org_id;

    if r.created_by is null then
      -- A venue rule is the venue's: counted by the server.
      v := public.metric_value(r.org_id, r.business_unit_id, r.metric, day);
    else
      perform set_config('request.jwt.claims',
        json_build_object('sub', r.created_by, 'email', r.created_by_email, 'role', 'authenticated')::text, true);
      perform set_config('role', 'authenticated', true);
      v := public.metric_value(r.org_id, r.business_unit_id, r.metric, day);
      execute 'reset role';
      perform set_config('request.jwt.claims', '', true);
    end if;

    crossed := v is not null and case r.comparator when 'ABOVE' then v > r.threshold else v < r.threshold end;
    if not crossed then
      continue;
    end if;
    ev := null;
    insert into public.metric_alert_events (org_id, rule_id, on_date, value, threshold)
    values (r.org_id, r.id, day, v, r.threshold)
    on conflict (rule_id, on_date) do nothing
    returning id into ev;
    if ev is null then
      continue;
    end if;
    select coalesce(b.name, 'the venue') into place from (select 1) x
      left join public.business_units b on b.id = r.business_unit_id;
    insert into public.notifications (org_id, kind, subject, body, audience_user_id, entity_type, entity_id)
    values (r.org_id, case when r.created_by is null then 'CCP_ALERT'::public.notification_kind else 'METRIC_ALERT'::public.notification_kind end,
            format('%s %s %s on %s', public.metric_label(r.metric), lower(r.comparator), trim_scale(r.threshold), to_char(day, 'FMDay DD Mon')),
            format('%s for %s on %s was %s, %s %s threshold of %s.', public.metric_label(r.metric), place,
                   to_char(day, 'FMDay DD Mon YYYY'), trim_scale(v), lower(r.comparator),
                   case when r.created_by is null then 'the venue''s' else 'your' end, trim_scale(r.threshold)),
            r.created_by, 'metric_alert_event', ev);
    raised := raised + 1;
  end loop;
  return raised;
end $$;
revoke all on function public.evaluate_metric_alerts(timestamptz, date) from public, anon, authenticated;

create or replace function public.seed_ccp_alert_rules(p_org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.metric_alert_rules (org_id, metric, comparator, threshold, created_by, created_by_email)
  select p_org, x.metric, x.comparator, x.threshold, null, null
    from (values ('CCP_BREACHES', 'ABOVE', 0), ('CCP_CHECKS_MISSED', 'ABOVE', 0), ('CCP_COMPLIANCE_PERCENT', 'BELOW', 95))
         x(metric, comparator, threshold)
   where not exists (select 1 from public.metric_alert_rules r
                      where r.org_id = p_org and r.created_by is null and r.metric = x.metric);
end $$;
revoke all on function public.seed_ccp_alert_rules(uuid) from public, anon, authenticated;

insert into public.organization_seeders (ordinal, function_name, note)
select coalesce(max(ordinal), 0) + 1, 'seed_ccp_alert_rules',
       'Venue alerts on critical control breaches, missed checks and compliance (0275)'
  from public.organization_seeders
on conflict (function_name) do nothing;

do $$
declare o record;
begin
  for o in select id from public.organizations loop
    perform public.seed_ccp_alert_rules(o.id);
  end loop;
end $$;
