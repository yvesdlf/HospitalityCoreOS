-- ---------------------------------------------------------------------------
-- INT-001 / INT-003: four holes in 0224, closed
-- ---------------------------------------------------------------------------
-- Found in review before the batch went up, each with a test in 153:
--
-- 1 · A run that died (a closed tab, a timed-out function, a database error
--     between two calls) stayed RUNNING, and the one-run-at-a-time index
--     then refused every later run of that connection for ever, with nothing
--     on any screen to clear it. A RUNNING run older than thirty minutes is
--     now retired as FAILED, saying it was abandoned, when the next run
--     starts. The runner also finishes its run whatever happens
--     (integration-runner.ts).
--
-- 2 · "Set, never shown" was not true. An administrator could change a
--     Simphony connection's sign-in host to a server of their own, press
--     Run now, and the function would post the username and password there.
--     Changing where a connection signs in, or as whom, now forgets its
--     credential, so it has to be typed again by somebody who knows it.
--
-- 3 · Deleting a connection left its Vault secret behind, readable by the
--     service role with nothing pointing at it. It is deleted with the
--     connection.
--
-- 4 · An item a person let go was pulled again on the next run and parked
--     afresh, so "let go" did not stick for an adapter that re-reads recent
--     days. A dismissed key now counts as dealt with.
-- ---------------------------------------------------------------------------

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

  -- A run nobody has heard from in thirty minutes is not running.
  update public.integration_runs
     set status = 'FAILED', finished_at = now(),
         error = 'abandoned: it stopped without finishing, and was closed when the next run started'
   where connection_id = p_connection and status = 'RUNNING'
     and started_at < now() - interval '30 minutes';

  begin
    insert into public.integration_runs (org_id, connection_id, retry_of)
    values (c.org_id, p_connection, p_retry_of) returning id into run;
  exception when unique_violation then
    raise exception 'this connection is already running; wait for that run to finish' using errcode = '55P03';
  end;
  return run;
end;
$$;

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
                  where connection_id = r.connection_id and idempotency_key = p_key)
      or exists (select 1 from public.integration_dead_letters
                  where connection_id = r.connection_id and idempotency_key = p_key and status = 'DISMISSED');
end;
$$;

create or replace function public.integration_connection_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    if old.secret_id is not null then
      delete from vault.secrets where id = old.secret_id;
    end if;
    return old;
  end if;
  if old.secret_id is not null and (
       new.provider is distinct from old.provider
    or new.settings -> 'auth_host' is distinct from old.settings -> 'auth_host'
    or new.settings -> 'host' is distinct from old.settings -> 'host'
    or new.settings -> 'org' is distinct from old.settings -> 'org'
    or new.settings -> 'username' is distinct from old.settings -> 'username'
    or new.settings -> 'client_id' is distinct from old.settings -> 'client_id') then
    delete from vault.secrets where id = old.secret_id;
    new.secret_id := null;
  end if;
  return new;
end;
$$;
revoke all on function public.integration_connection_guard() from public, anon, authenticated;

create trigger integration_connections_zz_forget_credential
  before update or delete on public.integration_connections
  for each row execute function public.integration_connection_guard();
