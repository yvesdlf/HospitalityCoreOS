-- ---------------------------------------------------------------------------
-- The venue's outside links: accounting, till, AI provider, licence. Only an
-- appointed administrator sees or changes them.
-- ---------------------------------------------------------------------------
-- yves, 2026-12-21: these "will be added by user once the app is up and
-- running; provide an area in the administration for these data to be added
-- in the setup, accessed only by an appointed administrator".
--
-- Being an admin is not enough. A credential to the accounts or the till
-- moves money and reads every sale, so the owner names who holds those keys,
-- and the list says who named them and when. Appointments are never deleted.
-- A removal is stamped on the row (the standing rule that every change is
-- timestamped), so "who could reach the Xero key in March" has an answer.
--
-- Scope: the providers that carry somebody else's credentials (accounting,
-- the till systems, AI, the licence). The file-drop till import, the test
-- feed and the public weather and events feeds stay with Administration
-- writers as before, because they hold no secret.
--
-- Decided on yves's behalf: only an owner appoints or removes, and may
-- appoint themselves. Nobody is appointed by default, so a new venue's owner
-- appoints first. That is one click for them, and it keeps "who holds the
-- keys" a decision someone made rather than a side effect of signing up.
-- ---------------------------------------------------------------------------

create table if not exists public.connection_administrators (
  id                 uuid primary key default gen_random_uuid(),
  org_id             uuid not null references public.organizations (id) on delete cascade,
  user_id            uuid not null references auth.users (id) on delete cascade,
  user_email         text,
  appointed_by       uuid not null,
  appointed_by_email text,
  appointed_at       timestamptz not null default now(),
  removed_by         uuid,
  removed_by_email   text,
  removed_at         timestamptz
);
create unique index if not exists connection_administrators_current
  on public.connection_administrators (org_id, user_id) where removed_at is null;

alter table public.connection_administrators enable row level security;
revoke all on public.connection_administrators from anon, authenticated;
grant select on public.connection_administrators to authenticated;
drop policy if exists connection_administrators_read on public.connection_administrators;
create policy connection_administrators_read on public.connection_administrators for select to authenticated
  using (public.can_read_section('ADMIN', org_id));

create or replace function public.auth_is_connection_admin(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.connection_administrators a
                  where a.org_id = p_org and a.user_id = auth.uid() and a.removed_at is null)
     and p_org in (select public.auth_org_ids())
     -- The keys sit behind the second step, like everything an owner does.
     and not public.auth_mfa_pending(p_org);
$$;
grant execute on function public.auth_is_connection_admin(uuid) to authenticated;

-- auth_is_owner (existing) also requires the owner's second step.

create or replace function public.appoint_connection_administrator(p_org uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.auth_is_owner(p_org) then
    raise exception 'only an owner of this venue appoints who holds its outside links' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.organization_members m where m.organization_id = p_org and m.user_id = p_user) then
    raise exception 'that person is not a member of this venue' using errcode = 'check_violation';
  end if;
  insert into public.connection_administrators (org_id, user_id, user_email, appointed_by, appointed_by_email)
  select p_org, p_user, u.email, auth.uid(), auth.jwt() ->> 'email' from auth.users u where u.id = p_user
  on conflict do nothing;
end $$;

create or replace function public.remove_connection_administrator(p_org uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.auth_is_owner(p_org) then
    raise exception 'only an owner of this venue removes who holds its outside links' using errcode = 'insufficient_privilege';
  end if;
  update public.connection_administrators
     set removed_at = now(), removed_by = auth.uid(), removed_by_email = auth.jwt() ->> 'email'
   where org_id = p_org and user_id = p_user and removed_at is null;
end $$;
revoke all on function public.appoint_connection_administrator(uuid, uuid), public.remove_connection_administrator(uuid, uuid) from public, anon;
grant execute on function public.appoint_connection_administrator(uuid, uuid), public.remove_connection_administrator(uuid, uuid) to authenticated;

-- A member who leaves the venue stops holding its keys, whatever the list says.
-- (auth_is_connection_admin also requires current membership.)

-- ── The providers ───────────────────────────────────────────────────────────
alter table public.integration_connections drop constraint if exists integration_connections_provider_check;
alter table public.integration_connections add constraint integration_connections_provider_check
  check (provider in ('TILL_FILE', 'SIMPHONY', 'TEST', 'WEATHER_METNO', 'EVENTS_ICS',
                      'XERO', 'QUICKBOOKS', 'SAGE', 'ACCOUNTING_OTHER',
                      'LIGHTSPEED', 'SQUARE', 'TOAST', 'POS_OTHER',
                      'AI_ANTHROPIC', 'AI_OPENAI', 'AI_OLLAMA', 'AI_OTHER',
                      'LICENCE'));

create or replace function public.connection_is_keyed(p_provider text)
returns boolean language sql immutable set search_path = '' as $$
  select p_provider not in ('TILL_FILE', 'TEST', 'WEATHER_METNO', 'EVENTS_ICS');
$$;

drop policy if exists integration_connections_read on public.integration_connections;
create policy integration_connections_read on public.integration_connections for select to authenticated
  using (public.can_read_section('ADMIN', org_id)
         and (not public.connection_is_keyed(provider) or public.auth_is_connection_admin(org_id)));

-- Writes by a signed-in person to a keyed link need the appointment, before
-- and after the change, so a link cannot be moved in or out of the keyed set
-- by someone who does not hold the keys. The runner (service role) and
-- migrations are not signed-in people.
create or replace function public.connection_appointment_guard()
returns trigger language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if coalesce(auth.role(), '') <> 'authenticated' then
    return coalesce(new, old);
  end if;
  for r in select x.org_id, x.provider from (select old.org_id, old.provider where tg_op <> 'INSERT'
                                            union all select new.org_id, new.provider where tg_op <> 'DELETE') x loop
    if public.connection_is_keyed(r.provider) and not public.auth_is_connection_admin(r.org_id) then
      raise exception 'only an appointed connections administrator may change this link'
        using errcode = 'insufficient_privilege', hint = 'An owner appoints them under Administration > Connections.';
    end if;
  end loop;
  return coalesce(new, old);
end $$;
-- Named to sort after integration_connections_set_org: triggers fire in name
-- order, and the first draft ran before the venue was filled in, so an
-- appointed administrator adding a link from the app was refused.
drop trigger if exists integration_connections_appointment_guard on public.integration_connections;
drop trigger if exists integration_connections_zy_appointment_guard on public.integration_connections;
create trigger integration_connections_zy_appointment_guard
  before insert or update or delete on public.integration_connections
  for each row execute function public.connection_appointment_guard();

create or replace function public.set_integration_secret(p_connection uuid, p_secret text)
returns void language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select id, org_id, provider, secret_id into c from public.integration_connections where id = p_connection;
  if c is null or not public.can_write_section('ADMIN', c.org_id)
     or (public.connection_is_keyed(c.provider) and not public.auth_is_connection_admin(c.org_id)) then
    raise exception 'only an appointed connections administrator of this venue may set this credential' using errcode = '42501';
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
end $$;

create or replace function public.integration_has_secret(p_connection uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select c.secret_id is not null
    from public.integration_connections c
   where c.id = p_connection and public.can_read_section('ADMIN', c.org_id)
     and (not public.connection_is_keyed(c.provider) or public.auth_is_connection_admin(c.org_id));
$$;

-- ── A local model ─────────────────────────────────────────────────────────
-- yves, 2026-12-21: "have the ability to use local host ai ie ollama and area
-- to enter local address ie http://localhost:11434". A local model needs an
-- address and usually no key. The address is checked here so a typo is
-- refused when it is entered, not when the first import fails. Plain http is
-- allowed because a model on the venue's own machine or network rarely has a
-- certificate.
create or replace function public.check_local_ai_settings()
returns trigger language plpgsql set search_path = '' as $$
declare u text := new.settings ->> 'base_url';
begin
  if new.provider = 'AI_OLLAMA' then
    if u is null or u !~* '^https?://[a-z0-9.\-\[\]:]+(:[0-9]{1,5})?/?$' then
      raise exception 'a local AI needs its address, such as http://localhost:11434' using errcode = '22023';
    end if;
    new.settings := new.settings || jsonb_build_object('base_url', rtrim(u, '/'));
  end if;
  return new;
end $$;
drop trigger if exists integration_connections_local_ai on public.integration_connections;
create trigger integration_connections_local_ai
  before insert or update of provider, settings on public.integration_connections
  for each row execute function public.check_local_ai_settings();
