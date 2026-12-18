-- ---------------------------------------------------------------------------
-- IAM-009: owners and admins sign in with a second step
-- ---------------------------------------------------------------------------
-- An owner or admin can change who has access, what things cost and what is
-- kept. A stolen password should not be enough to do that. Supabase Auth
-- does the second step (an authenticator app, TOTP) and says in the session
-- token how the person signed in: `aal` is 'aal2' after the second step and
-- 'aal1' after a password, a magic link or Apple alone.
--
-- The rule is held here, not on the screen (AGENTS §1). An owner or admin of
-- a venue whose deadline has passed, signed in without the second step:
--   reads what the sections let them read, so the app still opens, shows
--   them their venue and lets them set the second step up. Three lists that
--   only owners or admins read (privacy actions, report schedules, the
--   permission log) stay hidden until they have, since their read policies
--   ask the same owner and admin questions as the writes;
--   writes nothing: auth_can_write is false, every section is at most READ,
--   auth_is_owner and auth_is_admin say no, and the places whose write
--   rules check the role or read access themselves (membership,
--   invitations, a new report schedule) refuse by trigger. Their own
--   preferences, notices marked read, and accepting an invitation are not
--   held: they change nothing about the venue.
-- Cooks, chefs and viewers are not asked. Jobs with no signed-in person
-- (no auth.uid()) are untouched, as every guard here already is.
--
-- The deadline is per venue, `organizations.mfa_required_from`: thirty days
-- after a venue is created, and thirty days from this migration for venues
-- that already exist, so nobody is locked out by a deploy (yves, 2026-12-18:
-- "make this 30 day cycle"; it was fourteen).
--
-- The cycle: a second step lasts thirty days on a device. Supabase Auth
-- records each method used to sign in, with when, in the token's `amr`
-- claim, and a refreshed session keeps the original entries. So a session
-- whose authenticator code is more than thirty days old is treated as not
-- having taken the second step, and the app asks for the code again; the
-- password session itself carries on. What happens to a sole owner who loses
-- their phone is still awaiting yves's sign-off.
--
-- The three functions below are rewritten in full because there is no
-- registry to add a line to; each keeps the body it had, from the live
-- definition, and adds one gate. The suite holds the rest.
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column if not exists mfa_required_from timestamptz;

update public.organizations
   set mfa_required_from = now() + interval '30 days'
 where mfa_required_from is null;

alter table public.organizations
  alter column mfa_required_from set default (now() + interval '30 days'),
  alter column mfa_required_from set not null;

/*
 * True when the signed-in person is an owner or admin of this venue, the
 * venue's deadline has passed, and this session did not take the second
 * step within the last thirty days. The one question every gate below asks.
 */
create or replace function public.auth_mfa_pending(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
          or not exists (
            select 1 from jsonb_array_elements(
                     case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
             where a ->> 'method' in ('totp', 'phone', 'webauthn', 'mfa/totp', 'mfa/phone', 'mfa/webauthn')
               and (a ->> 'timestamp') ~ '^[0-9]+$'
               and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '30 days'))
     and exists (
       select 1 from public.organization_members m
         join public.organizations o on o.id = m.organization_id
        where m.user_id = auth.uid()
          and m.organization_id = p_org
          and m.role in ('OWNER', 'ADMIN')
          and o.mfa_required_from <= now());
$$;
grant execute on function public.auth_mfa_pending(uuid) to authenticated;

create or replace function public.auth_can_write(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.user_id = (select auth.uid())
      and m.organization_id = org
      and m.role in ('OWNER', 'ADMIN', 'CHEF')
  )
  and not public.auth_mfa_pending(org);
$$;

create or replace function public.auth_is_owner(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
     where m.user_id = (select auth.uid())
       and m.organization_id = org
       and m.role = 'OWNER')
  and not public.auth_mfa_pending(org);
$$;

create or replace function public.auth_is_admin(org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.organization_members m
     where m.user_id = (select auth.uid())
       and m.organization_id = org
       and m.role in ('OWNER', 'ADMIN')
  )
  and not public.auth_mfa_pending(org);
$$;

/*
 * Membership and invitations decide who gets in, and their rules check the
 * caller's role themselves (enforce_membership_rules, the invitation
 * policies), so the gates above never reach them. A trigger each, ahead of
 * those rules, rather than rewriting them.
 */
create or replace function public.refuse_without_second_step()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid := coalesce((to_jsonb(new) ->> tg_argv[0])::uuid, (to_jsonb(old) ->> tg_argv[0])::uuid);
begin
  /*
   * Accepting an invitation is not managing anybody: the person joining
   * adds themselves and marks their own invitation used. An invited admin
   * joining a venue past its deadline does both inside accept_invitation,
   * and the second statement would otherwise be refused, because by then
   * they are an admin without the second step.
   */
  -- Read through jsonb: plpgsql does not short-circuit, so `new.user_id`
  -- on a table without the column raises even behind a false condition.
  if tg_table_name = 'organization_members' and tg_op = 'INSERT'
     and (to_jsonb(new) ->> 'user_id')::uuid = auth.uid() then
    return new;
  end if;
  if tg_table_name = 'organization_invitations' and tg_op = 'UPDATE'
     and lower(to_jsonb(old) ->> 'email') = lower(coalesce(auth.jwt() ->> 'email', '')) then
    return new;
  end if;
  if public.auth_mfa_pending(org) then
    raise exception 'sign in with your second step to change this'
      using errcode = '42501', hint = 'Owners and admins confirm their sign-in with an authenticator app (IAM-009).';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger a_organization_members_second_step
  before insert or update or delete on public.organization_members
  for each row execute function public.refuse_without_second_step('organization_id');
create trigger a_organization_invitations_second_step
  before insert or update or delete on public.organization_invitations
  for each row execute function public.refuse_without_second_step('organization_id');
-- A report schedule sends what it reports somewhere every week; creating one
-- is checked by read access alone (0155), so it is held here too. Named to
-- fire after report_schedules_set_org_id, which fills in the venue.
create trigger z_report_schedules_second_step
  before insert on public.report_schedules
  for each row execute function public.refuse_without_second_step('org_id');

/*
 * The deadline can be brought forward by an admin, never put back by one:
 * otherwise the person the rule is for could switch it off for themselves
 * the day before it starts. Moving it later is a platform decision.
 */
create or replace function public.guard_mfa_deadline()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.mfa_required_from > old.mfa_required_from then
    raise exception 'the date two-step sign-in is required from can be brought forward, not put back';
  end if;
  return new;
end;
$$;

create trigger organizations_mfa_deadline
  before update of mfa_required_from on public.organizations
  for each row execute function public.guard_mfa_deadline();

create or replace function public.auth_section_level(p_section text, p_org uuid, p_unit uuid)
returns public.access_level
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  lvl public.access_level;
begin
  if exists (select 1 from public.organization_members m
              where m.user_id = auth.uid()
                and m.organization_id = p_org
                and m.role = 'OWNER') then
    lvl := 'WRITE'::public.access_level;
  else
    /*
     * The better of the unscoped grant and the grant for this unit, not the
     * more specific. WRITE sorts after READ sorts after NONE in the enum, so
     * max() is the rule and the enum is already written in that order.
     */
    lvl := coalesce(
      (select max(a.level)
         from public.member_access a
        where a.user_id = auth.uid()
          and a.section_code = p_section
          and a.org_id = p_org
          and (a.business_unit_id is null
               or (p_unit is not null and a.business_unit_id = p_unit))),
      'NONE'::public.access_level);
  end if;
  -- Without the second step an owner or admin reads, and writes nothing (IAM-009).
  if lvl = 'WRITE' and public.auth_mfa_pending(p_org) then
    lvl := 'READ'::public.access_level;
  end if;
  return lvl;
end
$$;

/*
 * What the screen needs to know about the signed-in person and this venue,
 * in one call: whether the second step is required of them, from when, and
 * whether this session has taken it. The rule itself is the functions above.
 */
create or replace function public.my_mfa_requirement(p_org uuid)
returns table (required boolean, required_from timestamptz, pending boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select m.role in ('OWNER', 'ADMIN'),
         o.mfa_required_from,
         public.auth_mfa_pending(p_org)
    from public.organization_members m
    join public.organizations o on o.id = m.organization_id
   where m.user_id = auth.uid() and m.organization_id = p_org;
$$;
grant execute on function public.my_mfa_requirement(uuid) to authenticated;
