-- ---------------------------------------------------------------------------
-- INS-009: Power BI and Tableau read the venue's figures with a key of their own
-- ---------------------------------------------------------------------------
-- A reporting tool has no person signed in, so it cannot carry a session.
-- It gets a key instead: a long random secret, shown once, that the venue's
-- appointed connection administrator (0282) makes, names, scopes and can
-- revoke. Only its SHA-256 is stored, so a copy of the database is not a
-- copy of the keys.
--
-- How the tools send it (checked 2026-12-21): both send an
-- `Authorization: Bearer …` header. Power BI does it through Web.Contents
-- with Headers, and needs a fixed base address with the dataset in
-- RelativePath so that scheduled refresh accepts it. Tableau does it through
-- its REST API Connector (Bearer, JSON or CSV; WDC 3.0 is deprecated). So
-- the key never goes in the address, where it would sit in proxy and
-- browser logs.
--
-- What a key can read, decided on yves's behalf:
--   - SALES: revenue_daily, takings by day, unit and channel.
--   - COST_OF_GOODS: cost_of_goods_daily, usage and waste cost by day and unit.
--   - Nothing derived from pay. Labour cost and profit per unit read the
--     PAY section, and 0169 made every pay read traceable to the person who
--     made it. A key belongs to nobody, so it does not read pay. If a venue
--     needs labour in Power BI, that is a decision for the owner, with its
--     own scope, and it is not made here.
--
-- One function, bi_read, does all the reading. It is security definer and
-- filters by the key's own venue. It never takes a venue from the caller,
-- because the views it reads are security invoker and as definer they would
-- otherwise return every venue. It is granted to service_role only, which
-- the edge function uses for this one call. Nothing that runs before sign-in
-- is callable by anon (test 23), and the function does exactly the same
-- whoever calls it, so the service role adds no reach.
--
-- Every call with a real key is written to bi_calls, including refusals. So bi_read returns
-- a refusal as a value instead of raising it, otherwise the ledger row would
-- be rolled back with the error. The ledger is append-only, except that it
-- leaves with its venue when the venue is deleted. ai_usage blocked that
-- cascade, which is the gap noted in PROGRESS; this ledger does not repeat it.
--
-- Caps: at most 366 days per call and 50,000 rows. A tool that wants more
-- asks in pieces, and the answer says when it was cut short.
-- ---------------------------------------------------------------------------

create table if not exists public.bi_keys (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  name              text not null check (btrim(name) <> ''),
  key_hash          text not null unique,
  key_hint          text not null,
  datasets          text[] not null
                    check (cardinality(datasets) > 0 and datasets <@ array['SALES', 'COST_OF_GOODS']),
  expires_on        date,
  created_by        uuid not null,
  created_by_email  text,
  created_at        timestamptz not null default now(),
  last_used_at      timestamptz,
  revoked_at        timestamptz,
  revoked_by_email  text,
  revoked_reason    text
);

alter table public.bi_keys enable row level security;
revoke all on public.bi_keys from anon, authenticated;
grant select on public.bi_keys to authenticated;
drop policy if exists bi_keys_read on public.bi_keys;
create policy bi_keys_read on public.bi_keys for select to authenticated
  using (public.auth_is_connection_admin(org_id));
-- key_hash is never shown, not even to the administrator.
revoke select on public.bi_keys from authenticated;
grant select (id, org_id, name, key_hint, datasets, expires_on, created_by_email, created_at,
              last_used_at, revoked_at, revoked_by_email, revoked_reason) on public.bi_keys to authenticated;

create table if not exists public.bi_calls (
  id          bigint generated always as identity primary key,
  org_id      uuid references public.organizations (id) on delete cascade,
  key_id      uuid references public.bi_keys (id) on delete cascade,
  dataset     text,
  from_date   date,
  to_date     date,
  row_count   integer,
  truncated   boolean not null default false,
  refused     text,
  called_at   timestamptz not null default now()
);
create index if not exists bi_calls_org_at on public.bi_calls (org_id, called_at desc);

alter table public.bi_calls enable row level security;
revoke all on public.bi_calls from anon, authenticated;
grant select on public.bi_calls to authenticated;
drop policy if exists bi_calls_read on public.bi_calls;
create policy bi_calls_read on public.bi_calls for select to authenticated
  using (public.auth_is_connection_admin(org_id));

create or replace function public.refuse_bi_call_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- A venue being deleted takes its ledger with it. By the time the cascade
  -- reaches this row, the organisation row is already gone. A call with an
  -- unknown key has no venue, and stays.
  if tg_op = 'DELETE' and old.org_id is not null and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'the reporting-tool call ledger is append-only';
end $$;
drop trigger if exists zz_bi_calls_append_only on public.bi_calls;
create trigger zz_bi_calls_append_only before update or delete on public.bi_calls
  for each row execute function public.refuse_bi_call_edit();

-- Keys change only through these functions, so the stamps cannot be forged.
create or replace function public.refuse_bi_key_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('hcos.bi_key_write', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'a reporting key is made or revoked, not edited';
end $$;
drop trigger if exists zz_bi_keys_guard on public.bi_keys;
create trigger zz_bi_keys_guard before insert or update or delete on public.bi_keys
  for each row execute function public.refuse_bi_key_edit();

-- Returns the secret once. It is never stored and cannot be shown again.
create or replace function public.create_bi_key(p_org uuid, p_name text, p_datasets text[], p_expires_on date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  secret text := 'hcos_bi_' || encode(extensions.gen_random_bytes(32), 'hex');
begin
  if not public.auth_is_connection_admin(p_org) then
    raise exception 'only an appointed connection administrator makes reporting keys' using errcode = '42501';
  end if;
  if p_expires_on is not null and p_expires_on <= public.venue_today(p_org) then
    raise exception 'a key that expires today or earlier would not work' using errcode = '23514';
  end if;
  perform set_config('hcos.bi_key_write', 'on', true);
  insert into public.bi_keys (org_id, name, key_hash, key_hint, datasets, expires_on, created_by, created_by_email)
  values (p_org, btrim(p_name), encode(extensions.digest(secret, 'sha256'), 'hex'), right(secret, 4),
          (select array_agg(distinct upper(d) order by upper(d)) from unnest(p_datasets) d), p_expires_on,
          auth.uid(), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));
  perform set_config('hcos.bi_key_write', '', true);
  return secret;
end $$;

create or replace function public.revoke_bi_key(p_key uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare k public.bi_keys;
begin
  select * into k from public.bi_keys where id = p_key;
  if not found or not public.auth_is_connection_admin(k.org_id) then
    raise exception 'only an appointed connection administrator revokes reporting keys' using errcode = '42501';
  end if;
  if k.revoked_at is not null then
    raise exception 'that key is already revoked' using errcode = '23514';
  end if;
  if btrim(coalesce(p_reason, '')) = '' then
    raise exception 'say why the key is being revoked' using errcode = '23514';
  end if;
  perform set_config('hcos.bi_key_write', 'on', true);
  update public.bi_keys
     set revoked_at = now(), revoked_reason = btrim(p_reason),
         revoked_by_email = nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
   where id = p_key;
  perform set_config('hcos.bi_key_write', '', true);
end $$;

revoke all on function public.create_bi_key(uuid, text, text[], date), public.revoke_bi_key(uuid, text) from public, anon;
grant execute on function public.create_bi_key(uuid, text, text[], date), public.revoke_bi_key(uuid, text) to authenticated;

create or replace function public.bi_read(p_key text, p_dataset text, p_from date, p_to date)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.bi_keys;
  ds text := upper(coalesce(p_dataset, ''));
  cap constant integer := 50000;
  out jsonb;
  n integer;
  why text;
begin
  select * into k from public.bi_keys
   where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');

  why := case
    when not found then 'unknown key'
    when k.revoked_at is not null then 'key revoked'
    when k.expires_on is not null and k.expires_on < public.venue_today(k.org_id) then 'key expired'
    when not (ds = any (k.datasets)) then 'dataset not allowed for this key'
    when p_from is null or p_to is null or p_to < p_from then 'from and to dates are required, from first'
    when p_to - p_from > 365 then 'at most 366 days per call'
  end;

  if why is not null then
    -- An unknown key is not logged. It belongs to no venue, so no
    -- administrator could ever see the row, and anybody sending junk would
    -- grow a ledger nobody may delete.
    if k.id is not null then
      insert into public.bi_calls (org_id, key_id, dataset, from_date, to_date, refused)
      values (k.org_id, k.id, left(ds, 40), p_from, p_to, why);
    end if;
    return jsonb_build_object('error', why);
  end if;

  if ds = 'SALES' then
    select coalesce(jsonb_agg(to_jsonb(r) order by r.on_date, r.business_unit_code, r.channel_code), '[]'::jsonb), count(*)
      into out, n
      from (select v.on_date, v.business_unit_code, v.business_unit_name, v.channel_code, v.channel_name,
                   v.channel_kind, v.gross_amount, v.commission_amount, v.net_amount, v.covers, v.spend_per_cover
              from public.revenue_daily v
             where v.org_id = k.org_id and v.on_date between p_from and p_to
             order by v.on_date, v.business_unit_code, v.channel_code
             limit cap + 1) r;
  else
    select coalesce(jsonb_agg(to_jsonb(r) order by r.on_date, r.business_unit_code), '[]'::jsonb), count(*)
      into out, n
      from (select v.on_date, b.code as business_unit_code, b.name as business_unit_name,
                   v.used_cost, v.wasted_cost, v.total_cost, v.movements_with_no_cost
              from public.cost_of_goods_daily v
              left join public.business_units b on b.id = v.business_unit_id
             where v.org_id = k.org_id and v.on_date between p_from and p_to
             order by v.on_date, b.code
             limit cap + 1) r;
  end if;

  if n > cap then
    out := out - cap;
  end if;
  insert into public.bi_calls (org_id, key_id, dataset, from_date, to_date, row_count, truncated)
  values (k.org_id, k.id, ds, p_from, p_to, least(n, cap), n > cap);
  perform set_config('hcos.bi_key_write', 'on', true);
  update public.bi_keys set last_used_at = now() where id = k.id;
  perform set_config('hcos.bi_key_write', '', true);

  return jsonb_build_object('dataset', ds, 'from', p_from, 'to', p_to,
                            'rows', out, 'row_count', least(n, cap), 'truncated', n > cap);
end $$;

revoke all on function public.bi_read(text, text, date, date) from public, anon, authenticated;
grant execute on function public.bi_read(text, text, date, date) to service_role;
