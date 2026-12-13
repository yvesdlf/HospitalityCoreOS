-- ---------------------------------------------------------------------------
-- AST-006: a warranty or a contract ending is told to the owner at 90, 30
-- and 7 days
-- ---------------------------------------------------------------------------
-- assets.warranty_until and contracts.ends_on / notice_by were recorded and
-- shown, and nothing ever said "this runs out next month". A warranty claim
-- after the date is a repair bill; a service contract that auto-renews
-- because nobody gave notice is a year's fees.
--
--   chase_expiries()   daily. For each asset (not disposed) with a
--                      warranty date, and each live contract's end date and,
--                      for one that renews by itself, its notice date: the
--                      tightest threshold of 90, 30 or 7 days it has reached
--                      that has not been told for that date. Reaching 7 days
--                      with nothing told sends the 7-day notice only, not
--                      three at once.
--   expiry_alerts_sent one row per thing, date and threshold told. Keyed on
--                      the date, so a warranty extended to a new date is
--                      told about again when that one comes near.
-- To the OWNER audience: a warranty claim or a contract notice commits the
-- business, which is the owner's call (the spec says "to the owner").
-- ---------------------------------------------------------------------------

create table public.expiry_alerts_sent (
  subject_type  text not null check (subject_type in ('asset_warranty', 'contract_end', 'contract_notice')),
  subject_id    uuid not null,
  for_date      date not null,
  threshold     integer not null check (threshold in (90, 30, 7)),
  told_at       timestamptz not null default now(),
  primary key (subject_type, subject_id, for_date, threshold)
);
alter table public.expiry_alerts_sent enable row level security;
revoke all on public.expiry_alerts_sent from anon, authenticated;

insert into public.notification_kind_sections (kind, section, note) values
  ('WARRANTY_EXPIRING', 'MAINTENANCE', 'An asset''s warranty (0193).'),
  ('CONTRACT_EXPIRING', 'SUPPLIERS', 'A supplier contract (0193).');

create or replace function public.chase_expiries()
returns integer
language plpgsql
security definer
set search_path to ''
as $$
declare
  x record;
  reached integer;
  n integer := 0;
begin
  for x in
    select 'asset_warranty'::text as kind, a.id, a.org_id, a.warranty_until as on_date, a.name as what
      from public.assets a
     where a.warranty_until is not null and a.status <> 'DISPOSED'
    union all
    select 'contract_end', c.id, c.org_id, c.ends_on, c.title
      from public.contracts c
     where c.ends_on is not null and c.status in ('ACTIVE', 'EXPIRING')
    union all
    select 'contract_notice', c.id, c.org_id, c.notice_by, c.title
      from public.contracts c
     where c.notice_by is not null and c.auto_renews and c.status in ('ACTIVE', 'EXPIRING')
  loop
    -- Past dates tell nobody: the moment has gone, and the lists show it.
    continue when x.on_date < current_date;
    reached := case when x.on_date - current_date <= 7 then 7
                    when x.on_date - current_date <= 30 then 30
                    when x.on_date - current_date <= 90 then 90 end;
    continue when reached is null;
    continue when exists (select 1 from public.expiry_alerts_sent s
                           where s.subject_type = x.kind and s.subject_id = x.id
                             and s.for_date = x.on_date and s.threshold <= reached);
    -- This threshold and every wider one: a notice at 7 days stands for the
    -- 30- and 90-day ones that were never sent.
    insert into public.expiry_alerts_sent (subject_type, subject_id, for_date, threshold)
    select x.kind, x.id, x.on_date, t from unnest(array[90, 30, 7]) t where t >= reached
    on conflict do nothing;

    perform public.notify(
      x.org_id,
      case when x.kind = 'asset_warranty' then 'WARRANTY_EXPIRING' else 'CONTRACT_EXPIRING' end::public.notification_kind,
      case x.kind
        when 'asset_warranty' then format('Warranty on %s ends in %s days', x.what, x.on_date - current_date)
        when 'contract_end'   then format('%s ends in %s days', x.what, x.on_date - current_date)
        else format('Give notice on %s within %s days or it renews', x.what, x.on_date - current_date) end,
      case x.kind
        when 'asset_warranty' then format('The warranty runs out on %s. Raise any claim before then.', x.on_date)
        when 'contract_end'   then format('The contract ends on %s.', x.on_date)
        else format('The notice date is %s. After it, the contract renews by itself.', x.on_date) end,
      'OWNER'::public.org_role,
      null,
      case when x.kind = 'asset_warranty' then 'assets' else 'contracts' end,
      x.id);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.chase_expiries() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('chase-expiries');
exception when others then
  null;   -- Not scheduled yet, the normal case on a fresh database.
end $$;
select cron.schedule('chase-expiries', '15 6 * * *', $job$ select public.chase_expiries() $job$);
