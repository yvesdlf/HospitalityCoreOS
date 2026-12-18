-- ---------------------------------------------------------------------------
-- INT-001: an adapter runs once, says what it did, and parks what it could not
-- ---------------------------------------------------------------------------
-- Every connection to an outside system (a till, an accounting package, a
-- weather feed) goes through the same four tables and the same functions, so
-- a run log reads the same whoever wrote the adapter.
--
--   integration_connections   what we connect to. Settings that are not
--                             secret are a column; the credential is a Vault
--                             secret the connection points at, scoped to that
--                             one connection (the spec: "no adapter reads
--                             another's credentials"). No browser role can
--                             read the pointer, let alone the secret.
--   integration_runs          one row per run. At most one RUNNING per
--                             connection, so two schedulers cannot double a
--                             day's sales. A replay is a new run that names
--                             the one it retries; the old one is never
--                             rewritten.
--   integration_items         the idempotency keys of everything applied,
--                             one per (connection, key). Offered again, a
--                             key is counted as a duplicate and not applied.
--   integration_dead_letters  an item that failed for good: its payload, the
--                             error and how many attempts. It stays OPEN
--                             until a person requeues it (the next run picks
--                             it up) or dismisses it with a reason. Silence is
--                             never a resolution.
--
-- Writes happen only through the functions below; the tables grant no insert,
-- update or delete to a browser. The functions accept the adapter runner (the
-- service role, from an edge function) or an ADMIN writer of the venue, for
-- an adapter run by hand from the app.
--
-- Permissions: the spec names manage_integrations and view_integration_logs.
-- This codebase guards by section, so both are ADMIN here. That and the
-- tables themselves are awaiting yves's sign-off (DECISIONS.md).
--
-- Money and stock: an adapter does not post either. A till adapter hands
-- takings to import_takings(), which keeps its own rules: every row checked
-- first, and a day somebody typed by hand is never overwritten.
-- ---------------------------------------------------------------------------

create table public.integration_connections (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  provider text not null check (provider in ('TILL_FILE', 'SIMPHONY', 'TEST')),
  name text not null check (length(btrim(name)) > 0),
  business_unit_id uuid references public.business_units(id) on delete set null,
  settings jsonb not null default '{}'::jsonb,
  secret_id uuid,
  active boolean not null default true,
  -- How often a healthy connection succeeds. Past this, it is stale.
  expected_every interval not null default interval '1 day',
  created_at timestamptz not null default now(),
  unique (org_id, name)
);

/*
 * A setting that looks like a credential is refused, so a password typed into
 * the settings box does not end up readable by everyone with ADMIN read.
 */
alter table public.integration_connections
  add constraint integration_connections_no_secret_in_settings
  check (not (settings ?| array['password', 'secret', 'client_secret', 'token', 'api_key']));

create trigger integration_connections_set_org before insert on public.integration_connections
  for each row execute function public.set_org_id();
create trigger integration_connections_section_guard
  before insert or update or delete on public.integration_connections
  for each row execute function public.require_section_write('ADMIN');

alter table public.integration_connections enable row level security;
create policy integration_connections_read on public.integration_connections for select to authenticated
  using (public.can_read_section('ADMIN', org_id));
create policy integration_connections_insert on public.integration_connections for insert to authenticated
  with check (public.auth_can_write(org_id));
create policy integration_connections_update on public.integration_connections for update to authenticated
  using (public.auth_can_write(org_id)) with check (public.auth_can_write(org_id));
create policy integration_connections_delete on public.integration_connections for delete to authenticated
  using (public.auth_can_write(org_id));

revoke all on public.integration_connections from anon, authenticated;
-- Every column but the secret's pointer.
grant select (id, org_id, provider, name, business_unit_id, settings, active, expected_every, created_at)
  on public.integration_connections to authenticated;
grant insert (id, org_id, provider, name, business_unit_id, settings, active, expected_every)
  on public.integration_connections to authenticated;
grant update (name, business_unit_id, settings, active, expected_every)
  on public.integration_connections to authenticated;
grant delete on public.integration_connections to authenticated;

create table public.integration_runs (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  retry_of uuid references public.integration_runs(id),
  status text not null default 'RUNNING'
    check (status in ('RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  items_applied integer not null default 0,
  items_duplicate integer not null default 0,
  items_dead integer not null default 0,
  error text,
  started_by text not null default coalesce(auth.jwt() ->> 'email', 'scheduler'),
  check ((status = 'RUNNING') = (finished_at is null))
);
create unique index integration_runs_one_at_a_time
  on public.integration_runs (connection_id) where status = 'RUNNING';
create index integration_runs_recent on public.integration_runs (connection_id, started_at desc);

create table public.integration_items (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  run_id uuid not null references public.integration_runs(id) on delete cascade,
  idempotency_key text not null check (length(idempotency_key) > 0),
  applied_at timestamptz not null default now(),
  unique (connection_id, idempotency_key)
);

create table public.integration_dead_letters (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  connection_id uuid not null references public.integration_connections(id) on delete cascade,
  run_id uuid not null references public.integration_runs(id) on delete cascade,
  idempotency_key text not null,
  payload jsonb not null,
  error text not null,
  attempts integer not null check (attempts > 0),
  status text not null default 'OPEN' check (status in ('OPEN', 'QUEUED', 'REPLAYED', 'DISMISSED')),
  resolved_by text,
  resolved_at timestamptz,
  resolution_note text,
  replayed_in uuid references public.integration_runs(id),
  created_at timestamptz not null default now(),
  check (status <> 'DISMISSED' or length(btrim(coalesce(resolution_note, ''))) > 0)
);
create index integration_dead_letters_open
  on public.integration_dead_letters (connection_id) where status in ('OPEN', 'QUEUED');

-- The three logs: read by ADMIN readers, written by nobody but the functions.
alter table public.integration_runs enable row level security;
alter table public.integration_items enable row level security;
alter table public.integration_dead_letters enable row level security;
create policy integration_runs_read on public.integration_runs for select to authenticated
  using (public.can_read_section('ADMIN', org_id));
create policy integration_items_read on public.integration_items for select to authenticated
  using (public.can_read_section('ADMIN', org_id));
create policy integration_dead_letters_read on public.integration_dead_letters for select to authenticated
  using (public.can_read_section('ADMIN', org_id));
revoke all on public.integration_runs, public.integration_items, public.integration_dead_letters
  from anon, authenticated;
grant select on public.integration_runs, public.integration_items, public.integration_dead_letters
  to authenticated;

insert into public.section_read_rules (table_name, section_code) values
  ('integration_connections', 'ADMIN'),
  ('integration_runs', 'ADMIN'),
  ('integration_items', 'ADMIN'),
  ('integration_dead_letters', 'ADMIN')
on conflict (table_name) do update set section_code = excluded.section_code, shared_because = null;

-- ---------------------------------------------------------------------------
-- Who may drive a connection: the runner, or an ADMIN writer of its venue.
-- ---------------------------------------------------------------------------
create or replace function public.integration_may_drive(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- The token's role, never current_user: inside a security definer
  -- function current_user is the owner, which is everybody. The first draft
  -- checked current_user and let a member with no access at all start a run.
  select coalesce(auth.role(), '') = 'service_role'
      or public.can_write_section('ADMIN', p_org);
$$;
revoke all on function public.integration_may_drive(uuid) from public, anon, authenticated;

create or replace function public.start_integration_run(p_connection uuid, p_retry_of uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  run uuid;
begin
  select id, org_id, active into c from public.integration_connections where id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if not c.active then
    raise exception 'this connection is switched off' using errcode = '22023';
  end if;
  if p_retry_of is not null and not exists (
      select 1 from public.integration_runs where id = p_retry_of and connection_id = p_connection) then
    raise exception 'a run can only retry an earlier run of the same connection' using errcode = '22023';
  end if;
  begin
    insert into public.integration_runs (org_id, connection_id, retry_of)
    values (c.org_id, p_connection, p_retry_of) returning id into run;
  exception when unique_violation then
    raise exception 'this connection is already running; wait for that run to finish' using errcode = '55P03';
  end;
  return run;
end;
$$;

/* Already applied by any earlier run? Read before applying, so a re-sent item costs nothing. */
create or replace function public.integration_item_applied(p_run uuid, p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
begin
  select org_id, connection_id into r from public.integration_runs where id = p_run;
  if r is null or not public.integration_may_drive(r.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  return exists (select 1 from public.integration_items
                  where connection_id = r.connection_id and idempotency_key = p_key);
end;
$$;

/*
 * Record that an item was applied. Returns false, and counts a duplicate, if
 * the key was already there: the caller should not have applied it, and the
 * run log says so rather than hiding it.
 */
create or replace function public.record_integration_item(p_run uuid, p_key text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  fresh boolean;
begin
  select org_id, connection_id, status into r from public.integration_runs where id = p_run;
  if r is null or not public.integration_may_drive(r.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if r.status <> 'RUNNING' then
    raise exception 'this run has finished; start another' using errcode = '22023';
  end if;
  insert into public.integration_items (org_id, connection_id, run_id, idempotency_key)
  values (r.org_id, r.connection_id, p_run, p_key)
  on conflict (connection_id, idempotency_key) do nothing;
  fresh := found;
  update public.integration_runs
     set items_applied = items_applied + case when fresh then 1 else 0 end,
         items_duplicate = items_duplicate + case when fresh then 0 else 1 end
   where id = p_run;
  -- An item that went through on a later attempt closes the letter it left.
  if fresh then
    update public.integration_dead_letters
       set status = 'REPLAYED', replayed_in = p_run, resolved_at = now(),
           resolved_by = coalesce(auth.jwt() ->> 'email', 'scheduler')
     where connection_id = r.connection_id and idempotency_key = p_key
       and status in ('OPEN', 'QUEUED');
  end if;
  return fresh;
end;
$$;

create or replace function public.dead_letter_integration_item(
  p_run uuid, p_key text, p_payload jsonb, p_error text, p_attempts integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  letter uuid;
begin
  select org_id, connection_id, status into r from public.integration_runs where id = p_run;
  if r is null or not public.integration_may_drive(r.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if r.status <> 'RUNNING' then
    raise exception 'this run has finished; start another' using errcode = '22023';
  end if;
  -- A letter already waiting for this key is superseded by the newer failure,
  -- not left open beside it: one open letter per item.
  update public.integration_dead_letters
     set status = 'REPLAYED', replayed_in = p_run, resolved_at = now(),
         resolved_by = coalesce(auth.jwt() ->> 'email', 'scheduler'),
         resolution_note = 'failed again; see the newer letter'
   where connection_id = r.connection_id and idempotency_key = p_key and status in ('OPEN', 'QUEUED');
  insert into public.integration_dead_letters
    (org_id, connection_id, run_id, idempotency_key, payload, error, attempts)
  values (r.org_id, r.connection_id, p_run, p_key, coalesce(p_payload, '{}'::jsonb),
          left(coalesce(nullif(btrim(p_error), ''), 'no error given'), 2000), greatest(p_attempts, 1))
  returning id into letter;
  update public.integration_runs set items_dead = items_dead + 1 where id = p_run;
  return letter;
end;
$$;

/*
 * Ends a run. The outcome is worked out, not chosen: an error is FAILED,
 * anything parked is PARTIAL, otherwise SUCCEEDED. A run cannot report itself
 * clean while it left letters behind.
 */
create or replace function public.finish_integration_run(p_run uuid, p_error text default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  outcome text;
begin
  select org_id, status, items_dead into r from public.integration_runs where id = p_run;
  if r is null or not public.integration_may_drive(r.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if r.status <> 'RUNNING' then
    raise exception 'this run has already finished' using errcode = '22023';
  end if;
  outcome := case when nullif(btrim(p_error), '') is not null then 'FAILED'
                  when r.items_dead > 0 then 'PARTIAL'
                  else 'SUCCEEDED' end;
  update public.integration_runs
     set status = outcome, finished_at = now(), error = left(nullif(btrim(p_error), ''), 2000)
   where id = p_run;
  return outcome;
end;
$$;

/* The letters the next run should try again, payload included. */
create or replace function public.queued_integration_letters(p_connection uuid)
returns table (id uuid, idempotency_key text, payload jsonb, attempts integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select org_id into c from public.integration_connections where integration_connections.id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  return query select d.id, d.idempotency_key, d.payload, d.attempts
                 from public.integration_dead_letters d
                where d.connection_id = p_connection and d.status = 'QUEUED'
                order by d.created_at;
end;
$$;

/* A person decides a letter: try it again, or let it go with a reason. */
create or replace function public.resolve_integration_letter(p_letter uuid, p_action text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  select org_id, status into d from public.integration_dead_letters where id = p_letter;
  if d is null or not public.can_write_section('ADMIN', d.org_id) then
    raise exception 'only an administrator of this venue may decide a failed item' using errcode = '42501';
  end if;
  if auth.uid() is null then
    raise exception 'a failed item is decided by a person, not the scheduler' using errcode = '42501';
  end if;
  if d.status not in ('OPEN', 'QUEUED') then
    raise exception 'this item has already been dealt with' using errcode = '22023';
  end if;
  if p_action = 'REQUEUE' then
    update public.integration_dead_letters set status = 'QUEUED' where id = p_letter;
  elsif p_action = 'DISMISS' then
    if length(btrim(coalesce(p_note, ''))) = 0 then
      raise exception 'say why this item is being let go' using errcode = '23514';
    end if;
    update public.integration_dead_letters
       set status = 'DISMISSED', resolution_note = btrim(p_note),
           resolved_at = now(), resolved_by = auth.jwt() ->> 'email'
     where id = p_letter;
  else
    raise exception 'unknown action %', p_action using errcode = '22023';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- The credential: written by an administrator, read by the runner alone.
-- ---------------------------------------------------------------------------
create or replace function public.set_integration_secret(p_connection uuid, p_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  select id, org_id, secret_id into c from public.integration_connections where id = p_connection;
  if c is null or not public.can_write_section('ADMIN', c.org_id) then
    raise exception 'only an administrator of this venue may set a connection''s credential' using errcode = '42501';
  end if;
  if length(coalesce(p_secret, '')) = 0 then
    raise exception 'the credential is empty' using errcode = '23514';
  end if;
  if c.secret_id is null then
    update public.integration_connections
       set secret_id = vault.create_secret(p_secret, 'integration:' || p_connection::text,
                                           'credential for one integration connection')
     where id = p_connection;
  else
    perform vault.update_secret(c.secret_id, p_secret);
  end if;
end;
$$;

/* Whether a credential is set, which is all the app ever needs to show. */
create or replace function public.integration_has_secret(p_connection uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select c.secret_id is not null
    from public.integration_connections c
   where c.id = p_connection and public.can_read_section('ADMIN', c.org_id);
$$;

/* The runner's way in. Granted to service_role only; a browser cannot call it. */
create or replace function public.integration_secret(p_connection uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select s.decrypted_secret
    from public.integration_connections c
    join vault.decrypted_secrets s on s.id = c.secret_id
   where c.id = p_connection;
$$;

revoke all on function public.start_integration_run(uuid, uuid) from public, anon;
revoke all on function public.integration_item_applied(uuid, text) from public, anon;
revoke all on function public.record_integration_item(uuid, text) from public, anon;
revoke all on function public.dead_letter_integration_item(uuid, text, jsonb, text, integer) from public, anon;
revoke all on function public.finish_integration_run(uuid, text) from public, anon;
revoke all on function public.queued_integration_letters(uuid) from public, anon;
revoke all on function public.resolve_integration_letter(uuid, text, text) from public, anon;
revoke all on function public.set_integration_secret(uuid, text) from public, anon;
revoke all on function public.integration_has_secret(uuid) from public, anon;
revoke all on function public.integration_secret(uuid) from public, anon, authenticated;
grant execute on function public.start_integration_run(uuid, uuid) to authenticated, service_role;
grant execute on function public.integration_item_applied(uuid, text) to authenticated, service_role;
grant execute on function public.record_integration_item(uuid, text) to authenticated, service_role;
grant execute on function public.dead_letter_integration_item(uuid, text, jsonb, text, integer) to authenticated, service_role;
grant execute on function public.finish_integration_run(uuid, text) to authenticated, service_role;
grant execute on function public.queued_integration_letters(uuid) to authenticated, service_role;
grant execute on function public.resolve_integration_letter(uuid, text, text) to authenticated;
grant execute on function public.set_integration_secret(uuid, text) to authenticated;
grant execute on function public.integration_has_secret(uuid) to authenticated;
grant execute on function public.integration_secret(uuid) to service_role;

-- ---------------------------------------------------------------------------
-- Freshness: when each connection last worked, and whether that is too long ago.
-- ---------------------------------------------------------------------------
create or replace view public.integration_freshness
with (security_invoker = true) as
select c.id as connection_id,
       c.org_id,
       c.name,
       c.provider,
       c.active,
       (select max(r.finished_at) from public.integration_runs r
         where r.connection_id = c.id and r.status in ('SUCCEEDED', 'PARTIAL')) as last_success_at,
       (select r.status from public.integration_runs r
         where r.connection_id = c.id order by r.started_at desc limit 1) as last_status,
       (select count(*) from public.integration_dead_letters d
         where d.connection_id = c.id and d.status in ('OPEN', 'QUEUED'))::integer as open_letters,
       c.active and coalesce(
         (select max(r.finished_at) from public.integration_runs r
           where r.connection_id = c.id and r.status in ('SUCCEEDED', 'PARTIAL'))
           < now() - c.expected_every,
         true) as stale
  from public.integration_connections c;
grant select on public.integration_freshness to authenticated;
