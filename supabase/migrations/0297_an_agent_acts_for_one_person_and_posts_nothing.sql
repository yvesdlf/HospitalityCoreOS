-- ---------------------------------------------------------------------------
-- INT-009: an AI agent reads as one named person, and posts nothing itself
-- ---------------------------------------------------------------------------
-- Gap Brief Part 2 §7.7: "Expose CCOS actions to AI agents through an MCP
-- server with the same RBAC as the UI ... Every AI action is recorded in the
-- audit log with the human it acted for. Money and stock postings always need
-- human confirmation."
--
-- GAP_RECONCILIATION said not to build this while the approval trigger
-- trusted a client-supplied actor_id. 0085 fixed that: the trigger stamps
-- auth.uid() over whatever the row says, so the gate is cleared.
--
-- How it works, decided on yves's behalf:
--
--   - The venue's appointed connection administrator (0282) switches agents on
--     for the venue. Off by default.
--   - Each member then makes a key for themself, and only for themself. An
--     agent holding it is that person: same venue, same sections, same units.
--     The administrator does not make keys for other people, because then a
--     key would act for somebody who never agreed to it.
--   - A key expires within 90 days and can be revoked by its holder or the
--     administrator. Only its SHA-256 is stored, as with reporting keys (0291).
--   - The MCP endpoint (supabase/functions/mcp) looks the key up with
--     agent_identity(), then runs the tool's query in a transaction as the
--     `authenticated` role, with the person's claims and the venue's time
--     zone, exactly as PostgREST does for the app. RLS is therefore the app's
--     own. The claims also carry `hcos_agent_key`, which is how the database
--     knows the call came from an agent.
--   - An agent's session is a first step only (aal1). Where a venue requires
--     the second step, 0204 already reduces that to reading, with no owner or
--     admin powers. An agent never carries a person's second step.
--
-- Postings need a person, enforced here rather than in the endpoint: on the
-- agent path every table refuses every write (aaa_agent_read_only, a
-- statement trigger on every table in public). The exceptions are an agent
-- proposing something (agent_proposals, insert only) and the pay-read trace
-- (0169), which records that the person's agent read pay. A proposal is a
-- suggestion the person sees in the app. They do it there, in their own
-- session, through the same screens and controls as anything else, and then
-- mark the proposal done or declined. Settling one is refused on the agent
-- path, so an agent cannot confirm its own proposal.
--
-- A table added later does not have the trigger until agent_guard_all() runs.
-- Test 211 fails if any table in public is missing it.
--
-- Every call is written to agent_calls, including refusals. It names the key,
-- the person, the tool and the outcome. It is append-only and leaves with its
-- venue.
-- ---------------------------------------------------------------------------

-- ── Who is calling ─────────────────────────────────────────────────────────
-- The key id from the claims. Only the MCP endpoint sets that claim: a token
-- from Supabase Auth carries the person's own claims, and nobody can add a
-- top-level claim to one.
create or replace function public.auth_agent_key()
returns uuid language sql stable set search_path = '' as $$
  select case when coalesce(auth.jwt() ->> 'hcos_agent_key', '') ~ '^[0-9a-f-]{36}$'
              then (auth.jwt() ->> 'hcos_agent_key')::uuid end
$$;
grant execute on function public.auth_agent_key() to authenticated, service_role;

-- ── Venue switch ──────────────────────────────────────────────────────────
create table if not exists public.agent_access (
  org_id            uuid primary key references public.organizations (id) on delete cascade,
  enabled           boolean not null default false,
  changed_by_email  text,
  changed_at        timestamptz not null default now()
);
alter table public.agent_access enable row level security;
revoke all on public.agent_access from anon, authenticated;
grant select on public.agent_access to authenticated;
drop policy if exists agent_access_read on public.agent_access;
create policy agent_access_read on public.agent_access for select to authenticated
  using (org_id in (select public.auth_org_ids()));

create or replace function public.set_agent_access(p_org uuid, p_enabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if public.auth_agent_key() is not null then
    raise exception 'an agent cannot change whether agents are allowed' using errcode = '42501';
  end if;
  if not public.auth_is_connection_admin(p_org) then
    raise exception 'only an appointed connection administrator switches AI agents on or off' using errcode = '42501';
  end if;
  insert into public.agent_access (org_id, enabled, changed_by_email, changed_at)
  values (p_org, coalesce(p_enabled, false), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), now())
  on conflict (org_id) do update
     set enabled = excluded.enabled, changed_by_email = excluded.changed_by_email, changed_at = now();
end $$;
revoke all on function public.set_agent_access(uuid, boolean) from public, anon;
grant execute on function public.set_agent_access(uuid, boolean) to authenticated;

-- ── Keys ──────────────────────────────────────────────────────────────────
create table if not exists public.agent_keys (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  user_id           uuid not null references auth.users (id) on delete cascade,
  user_email        text,
  name              text not null check (btrim(name) <> ''),
  key_hash          text not null unique,
  key_hint          text not null,
  expires_on        date not null,
  created_at        timestamptz not null default now(),
  last_used_at      timestamptz,
  revoked_at        timestamptz,
  revoked_by_email  text,
  revoked_reason    text
);
create index if not exists agent_keys_org_user on public.agent_keys (org_id, user_id);

alter table public.agent_keys enable row level security;
revoke all on public.agent_keys from anon, authenticated;
drop policy if exists agent_keys_read on public.agent_keys;
create policy agent_keys_read on public.agent_keys for select to authenticated
  using (org_id in (select public.auth_org_ids())
         and (user_id = auth.uid() or public.auth_is_connection_admin(org_id)));
grant select (id, org_id, user_id, user_email, name, key_hint, expires_on, created_at,
              last_used_at, revoked_at, revoked_by_email, revoked_reason) on public.agent_keys to authenticated;

create or replace function public.refuse_agent_key_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('hcos.agent_key_write', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from auth.users u where u.id = old.user_id) then
    return old;
  end if;
  raise exception 'an agent key is made or revoked, not edited';
end $$;
drop trigger if exists zz_agent_keys_guard on public.agent_keys;
create trigger zz_agent_keys_guard before insert or update or delete on public.agent_keys
  for each row execute function public.refuse_agent_key_edit();

-- Returns the secret once. It is never stored and cannot be shown again.
create or replace function public.create_agent_key(p_org uuid, p_name text, p_expires_on date)
returns text language plpgsql security definer set search_path = '' as $$
declare
  secret text := 'hcos_agent_' || encode(extensions.gen_random_bytes(32), 'hex');
  today date := public.venue_today(p_org);
begin
  if public.auth_agent_key() is not null then
    raise exception 'an agent cannot make agent keys' using errcode = '42501';
  end if;
  if auth.uid() is null or p_org not in (select public.auth_org_ids()) then
    raise exception 'only a member of this venue makes an agent key for it' using errcode = '42501';
  end if;
  -- Where the venue asks for the second step, a key is made only after it.
  if public.auth_mfa_pending(p_org) then
    raise exception 'take the second sign-in step before making an agent key' using errcode = '42501';
  end if;
  if not coalesce((select a.enabled from public.agent_access a where a.org_id = p_org), false) then
    raise exception 'AI agents are not switched on for this venue; the connection administrator does that' using errcode = '42501';
  end if;
  if btrim(coalesce(p_name, '')) = '' then
    raise exception 'name the key after the agent or tool that will hold it' using errcode = '23514';
  end if;
  if p_expires_on is null or p_expires_on <= today or p_expires_on > today + 90 then
    raise exception 'an agent key expires between tomorrow and 90 days from today' using errcode = '23514';
  end if;
  perform set_config('hcos.agent_key_write', 'on', true);
  insert into public.agent_keys (org_id, user_id, user_email, name, key_hash, key_hint, expires_on)
  values (p_org, auth.uid(), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''), btrim(p_name),
          encode(extensions.digest(secret, 'sha256'), 'hex'), right(secret, 4), p_expires_on);
  perform set_config('hcos.agent_key_write', '', true);
  return secret;
end $$;

create or replace function public.revoke_agent_key(p_key uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare k public.agent_keys;
begin
  if public.auth_agent_key() is not null then
    raise exception 'an agent cannot revoke agent keys' using errcode = '42501';
  end if;
  select * into k from public.agent_keys where id = p_key;
  if not found or not (k.org_id in (select public.auth_org_ids())
                       and (k.user_id = auth.uid() or public.auth_is_connection_admin(k.org_id))) then
    raise exception 'only the key''s holder or the connection administrator revokes it' using errcode = '42501';
  end if;
  if k.revoked_at is not null then
    raise exception 'that key is already revoked' using errcode = '23514';
  end if;
  perform set_config('hcos.agent_key_write', 'on', true);
  update public.agent_keys
     set revoked_at = now(), revoked_reason = nullif(btrim(coalesce(p_reason, '')), ''),
         revoked_by_email = nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
   where id = p_key;
  perform set_config('hcos.agent_key_write', '', true);
end $$;

revoke all on function public.create_agent_key(uuid, text, date), public.revoke_agent_key(uuid, text) from public, anon;
grant execute on function public.create_agent_key(uuid, text, date), public.revoke_agent_key(uuid, text) to authenticated;

-- ── The ledger ────────────────────────────────────────────────────────────
create table if not exists public.agent_calls (
  id          bigint generated always as identity primary key,
  org_id      uuid references public.organizations (id) on delete cascade,
  key_id      uuid references public.agent_keys (id) on delete cascade,
  user_id     uuid,
  user_email  text,
  tool        text,
  arguments   jsonb,
  outcome     text not null check (outcome in ('OK', 'REFUSED', 'ERROR')),
  detail      text,
  row_count   integer,
  called_at   timestamptz not null default now()
);
create index if not exists agent_calls_org_at on public.agent_calls (org_id, called_at desc);

alter table public.agent_calls enable row level security;
revoke all on public.agent_calls from anon, authenticated;
grant select on public.agent_calls to authenticated;
drop policy if exists agent_calls_read on public.agent_calls;
create policy agent_calls_read on public.agent_calls for select to authenticated
  using (org_id in (select public.auth_org_ids())
         and (user_id = auth.uid() or public.auth_is_connection_admin(org_id)));

create or replace function public.refuse_agent_call_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and old.org_id is not null
     and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'the agent call ledger is append-only';
end $$;
drop trigger if exists zz_agent_calls_append_only on public.agent_calls;
create trigger zz_agent_calls_append_only before update or delete on public.agent_calls
  for each row execute function public.refuse_agent_call_edit();

-- ── Identity, for the endpoint only ───────────────────────────────────────
-- Refusals come back as a value, not an error, so the endpoint can log them.
-- A key that matches nothing is not logged: there is no venue to log it to,
-- and a stream of guesses would otherwise fill the table (0291's lesson).
create or replace function public.agent_identity(p_key text)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  k public.agent_keys;
  role_now public.org_role;
begin
  select * into k from public.agent_keys
   where key_hash = encode(extensions.digest(coalesce(p_key, ''), 'sha256'), 'hex');
  if not found then
    return jsonb_build_object('refused', 'unknown key');
  end if;
  select m.role into role_now from public.organization_members m
   where m.organization_id = k.org_id and m.user_id = k.user_id;
  if k.revoked_at is not null then
    return jsonb_build_object('refused', 'key revoked', 'key_id', k.id, 'org_id', k.org_id, 'user_id', k.user_id);
  elsif k.expires_on < public.venue_today(k.org_id) then
    return jsonb_build_object('refused', 'key expired', 'key_id', k.id, 'org_id', k.org_id, 'user_id', k.user_id);
  elsif role_now is null then
    return jsonb_build_object('refused', 'the key''s holder is no longer a member', 'key_id', k.id, 'org_id', k.org_id, 'user_id', k.user_id);
  elsif not coalesce((select a.enabled from public.agent_access a where a.org_id = k.org_id), false) then
    return jsonb_build_object('refused', 'AI agents are switched off for this venue', 'key_id', k.id, 'org_id', k.org_id, 'user_id', k.user_id);
  end if;
  perform set_config('hcos.agent_key_write', 'on', true);
  update public.agent_keys set last_used_at = now() where id = k.id;
  perform set_config('hcos.agent_key_write', '', true);
  return jsonb_build_object(
    'key_id', k.id, 'org_id', k.org_id, 'user_id', k.user_id,
    'email', (select u.email from auth.users u where u.id = k.user_id),
    'timezone', public.org_timezone(k.org_id),
    'claims', jsonb_build_object(
      'sub', k.user_id, 'role', 'authenticated', 'aal', 'aal1',
      'email', (select u.email from auth.users u where u.id = k.user_id),
      'hcos_agent_key', k.id));
end $$;

create or replace function public.agent_log(
  p_key uuid, p_tool text, p_arguments jsonb, p_outcome text, p_detail text, p_rows integer)
returns void language sql security definer set search_path = '' as $$
  insert into public.agent_calls (org_id, key_id, user_id, user_email, tool, arguments, outcome, detail, row_count)
  select k.org_id, k.id, k.user_id, k.user_email, left(p_tool, 100),
         case when length(coalesce(p_arguments, '{}'::jsonb)::text) > 4000
              then jsonb_build_object('truncated', true) else p_arguments end,
         p_outcome, left(p_detail, 1000), p_rows
    from public.agent_keys k where k.id = p_key;
$$;

revoke all on function public.agent_identity(text), public.agent_log(uuid, text, jsonb, text, text, integer)
  from public, anon, authenticated;
grant execute on function public.agent_identity(text), public.agent_log(uuid, text, jsonb, text, text, integer)
  to service_role;

-- ── Proposals ─────────────────────────────────────────────────────────────
create table if not exists public.agent_proposals (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid not null references public.organizations (id) on delete cascade,
  key_id            uuid references public.agent_keys (id) on delete set null,
  user_id           uuid not null,
  kind              text not null check (kind in ('REQUISITION', 'WASTE')),
  summary           text not null check (btrim(summary) <> ''),
  payload           jsonb not null,
  status            text not null default 'PENDING' check (status in ('PENDING', 'DONE', 'DECLINED')),
  proposed_at       timestamptz not null default now(),
  settled_at        timestamptz,
  settled_by_email  text,
  settled_note      text
);
create index if not exists agent_proposals_user on public.agent_proposals (user_id, status);

alter table public.agent_proposals enable row level security;
revoke all on public.agent_proposals from anon, authenticated;
grant select on public.agent_proposals to authenticated;
drop policy if exists agent_proposals_read on public.agent_proposals;
create policy agent_proposals_read on public.agent_proposals for select to authenticated
  using (user_id = auth.uid() and org_id in (select public.auth_org_ids()));

create or replace function public.refuse_agent_proposal_edit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_setting('hcos.agent_proposal_write', true) = 'on' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'an agent proposal is made by an agent and settled by its person, not edited';
end $$;
drop trigger if exists zz_agent_proposals_guard on public.agent_proposals;
create trigger zz_agent_proposals_guard before insert or update or delete on public.agent_proposals
  for each row execute function public.refuse_agent_proposal_edit();

create or replace function public.agent_propose(p_kind text, p_summary text, p_payload jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  k public.agent_keys;
  new_id uuid;
begin
  select * into k from public.agent_keys where id = public.auth_agent_key();
  if not found or k.user_id <> auth.uid() or k.revoked_at is not null then
    raise exception 'only an agent proposes, through its own key' using errcode = '42501';
  end if;
  if (select count(*) from public.agent_proposals p
       where p.user_id = k.user_id and p.status = 'PENDING') >= 50 then
    raise exception 'fifty proposals are already waiting; settle some first' using errcode = '23514';
  end if;
  perform set_config('hcos.agent_proposal_write', 'on', true);
  insert into public.agent_proposals (org_id, key_id, user_id, kind, summary, payload)
  values (k.org_id, k.id, k.user_id, upper(p_kind), left(btrim(coalesce(p_summary, '')), 500), coalesce(p_payload, '{}'::jsonb))
  returning id into new_id;
  perform set_config('hcos.agent_proposal_write', '', true);
  return new_id;
end $$;

create or replace function public.settle_agent_proposal(p_id uuid, p_status text, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare p public.agent_proposals;
begin
  if public.auth_agent_key() is not null then
    raise exception 'an agent cannot settle a proposal; its person does, in the app' using errcode = '42501';
  end if;
  select * into p from public.agent_proposals where id = p_id;
  if not found or p.user_id <> auth.uid() then
    raise exception 'only the person the agent acted for settles its proposal' using errcode = '42501';
  end if;
  if p.status <> 'PENDING' then
    raise exception 'that proposal is already settled' using errcode = '23514';
  end if;
  if upper(coalesce(p_status, '')) not in ('DONE', 'DECLINED') then
    raise exception 'a proposal is settled as DONE or DECLINED' using errcode = '23514';
  end if;
  perform set_config('hcos.agent_proposal_write', 'on', true);
  update public.agent_proposals
     set status = upper(p_status), settled_at = now(), settled_note = nullif(btrim(coalesce(p_note, '')), ''),
         settled_by_email = nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '')
   where id = p_id;
  perform set_config('hcos.agent_proposal_write', '', true);
end $$;

revoke all on function public.agent_propose(text, text, jsonb), public.settle_agent_proposal(uuid, text, text) from public, anon;
grant execute on function public.agent_propose(text, text, jsonb), public.settle_agent_proposal(uuid, text, text) to authenticated;

-- ── On the agent path, nothing is written ──────────────────────────────────
create or replace function public.refuse_agent_write() returns trigger
language plpgsql set search_path = '' as $$
begin
  if public.auth_agent_key() is null then
    return null;
  end if;
  if tg_op = 'INSERT' and tg_table_name in ('agent_proposals', 'pay_reads') then
    return null;
  end if;
  raise exception 'an AI agent does not write to %; it proposes, and its person does it in the app', tg_table_name
    using errcode = '42501';
end $$;

create or replace function public.agent_guard_all()
returns integer language plpgsql set search_path = '' as $$
declare
  t record;
  n integer := 0;
begin
  for t in select c.relname from pg_class c join pg_namespace s on s.oid = c.relnamespace
            where s.nspname = 'public' and c.relkind in ('r', 'p')
              and not exists (select 1 from pg_trigger g where g.tgrelid = c.oid and g.tgname = 'aaa_agent_read_only')
  loop
    execute format('create trigger aaa_agent_read_only before insert or update or delete on public.%I
                      for each statement execute function public.refuse_agent_write()', t.relname);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.agent_guard_all() from public, anon, authenticated;

select public.agent_guard_all();
