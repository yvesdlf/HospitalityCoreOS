-- ---------------------------------------------------------------------------
-- INS-007: thresholds on the day's figures, per venue, that raise an alert
-- ---------------------------------------------------------------------------
-- A rule is "tell me when yesterday's labour was above 32 % of sales" (for
-- the venue, or one outlet). Each morning the rules are checked against the
-- day before, in the venue's own time zone, and a crossing becomes a notice
-- to the person who set the rule. Once per rule per day, however often the
-- check runs.
--
-- The figures are unit_profit_daily's, which is behind Pay (0155): a rule
-- can only be set by somebody who can read Pay, and is checked as that
-- person, through the same gates as the screen, the way a scheduled report
-- is rendered as its author. Somebody who has left the venue has their rules
-- switched off rather than evaluated on their old rights.
--
-- A day with no figure (no takings recorded, say) raises nothing: no number
-- is not a number below the threshold. A percentage with no sales behind it
-- is likewise no number.
--
-- Data model change (metric_alert_rules, metric_alert_events): awaiting
-- yves's sign-off.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('METRIC_ALERT', 'PAY', 'A day''s figure crossed a threshold you set (0245).')
on conflict (kind) do nothing;

create table if not exists public.metric_alert_rules (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  business_unit_id uuid references public.business_units(id) on delete cascade,
  metric text not null check (metric in ('NET_SALES', 'COVERS', 'LABOUR_PERCENT', 'FOOD_COST_PERCENT', 'WASTE_COST', 'GROSS_PROFIT_PERCENT')),
  comparator text not null check (comparator in ('ABOVE', 'BELOW')),
  threshold numeric(18,5) not null,
  enabled boolean not null default true,
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  created_by_email text not null default coalesce(auth.jwt() ->> 'email', ''),
  created_at timestamptz not null default now()
);

create table if not exists public.metric_alert_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  rule_id uuid not null references public.metric_alert_rules(id) on delete cascade,
  on_date date not null,
  value numeric(18,5) not null,
  threshold numeric(18,5) not null,
  raised_at timestamptz not null default now(),
  unique (rule_id, on_date)
);

alter table public.metric_alert_rules enable row level security;
alter table public.metric_alert_events enable row level security;
create policy metric_alert_rules_read on public.metric_alert_rules for select to authenticated
  using (public.can_read_section('PAY', org_id));
create policy metric_alert_rules_insert on public.metric_alert_rules for insert to authenticated
  with check (created_by = auth.uid() and org_id in (select public.auth_org_ids()) and public.can_read_section('PAY', org_id));
-- A rule is its author's: another person may see it but not change or remove it.
create policy metric_alert_rules_update on public.metric_alert_rules for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid() and public.can_read_section('PAY', org_id));
create policy metric_alert_rules_delete on public.metric_alert_rules for delete to authenticated
  using (created_by = auth.uid());
grant select, insert, update, delete on public.metric_alert_rules to authenticated;

create policy metric_alert_events_read on public.metric_alert_events for select to authenticated
  using (public.can_read_section('PAY', org_id));
grant select on public.metric_alert_events to authenticated;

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
  return new;
end;
$$;
revoke all on function public.metric_alert_rules_same_org() from public, anon, authenticated;
create trigger metric_alert_rules_tenant before insert or update on public.metric_alert_rules
  for each row execute function public.metric_alert_rules_same_org();

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('metric_alert_rules', 'PAY', null), ('metric_alert_events', 'PAY', null)
on conflict (table_name) do nothing;

-- The day's figure, as the caller can see it. Null when there is no figure.
create or replace function public.metric_value(p_org uuid, p_unit uuid, p_metric text, p_on date)
returns numeric
language sql
stable
security invoker
set search_path = ''
as $$
  with d as (
    select sum(revenue_net) as net, sum(covers) as covers, sum(labour_cost) as labour,
           sum(goods_cost) as goods, sum(waste_cost) as waste, sum(gross_profit) as gp, count(*) as n
      from public.unit_profit_daily
     where org_id = p_org and on_date = p_on and (p_unit is null or business_unit_id = p_unit)
  )
  select case when d.n = 0 then null else
    case p_metric
      when 'NET_SALES' then round(d.net, 2)
      when 'COVERS' then d.covers
      when 'WASTE_COST' then round(d.waste, 2)
      when 'LABOUR_PERCENT' then case when d.net > 0 and d.labour is not null then round(100 * d.labour / d.net, 1) end
      when 'FOOD_COST_PERCENT' then case when d.net > 0 and d.goods is not null then round(100 * d.goods / d.net, 1) end
      when 'GROSS_PROFIT_PERCENT' then case when d.net > 0 then round(100 * d.gp / d.net, 1) end
    end end
    from d;
$$;
revoke all on function public.metric_value(uuid, uuid, text, date) from public, anon;
grant execute on function public.metric_value(uuid, uuid, text, date) to authenticated;

create or replace function public.metric_label(p_metric text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_metric
    when 'NET_SALES' then 'Net sales' when 'COVERS' then 'Covers'
    when 'LABOUR_PERCENT' then 'Labour % of sales' when 'FOOD_COST_PERCENT' then 'Food cost % of sales'
    when 'WASTE_COST' then 'Waste' when 'GROSS_PROFIT_PERCENT' then 'Gross profit %' else p_metric end;
$$;

/*
 * Check every enabled rule against the day before, in each venue's time
 * zone. Called by pg_cron as postgres; p_on overrides the day (tests, and a
 * re-run after a late takings entry). Each rule is evaluated as its author,
 * and the role and claims are put back before anything is written.
 */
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
    if not exists (select 1 from public.organization_members m where m.organization_id = r.org_id and m.user_id = r.created_by) then
      update public.metric_alert_rules set enabled = false where id = r.id;
      continue;
    end if;
    select coalesce(p_on, ((p_now at time zone coalesce(o.timezone, 'UTC'))::date - 1)) into day
      from public.organizations o where o.id = r.org_id;

    perform set_config('request.jwt.claims',
      json_build_object('sub', r.created_by, 'email', r.created_by_email, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    v := public.metric_value(r.org_id, r.business_unit_id, r.metric, day);
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);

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
    values (r.org_id, 'METRIC_ALERT',
            format('%s %s %s on %s', public.metric_label(r.metric), lower(r.comparator), trim_scale(r.threshold), to_char(day, 'FMDay DD Mon')),
            format('%s for %s on %s was %s, %s your threshold of %s.', public.metric_label(r.metric), place,
                   to_char(day, 'FMDay DD Mon YYYY'), trim_scale(v), lower(r.comparator), trim_scale(r.threshold)),
            r.created_by, 'metric_alert_event', ev);
    raised := raised + 1;
  end loop;
  return raised;
end $$;
revoke all on function public.evaluate_metric_alerts(timestamptz, date) from public, anon, authenticated;

-- Hourly: each venue's "yesterday" turns over at its own midnight, and the
-- unique (rule, day) makes the later runs of the day no-ops.
select cron.schedule('evaluate-metric-alerts', '20 * * * *', $$select public.evaluate_metric_alerts()$$);
