-- ---------------------------------------------------------------------------
-- IAM-006, IAM-010: role changes, removals and access grants go through
-- server functions, and every one is logged with who did it and why
-- ---------------------------------------------------------------------------
-- Before this, Settings changed a role or removed a member with a direct
-- UPDATE or DELETE on organization_members. 0024's trigger made those writes
-- safe (no self-promotion, only an owner makes an owner, the last owner
-- stays), but nothing recorded them: the field audit in 0126 covers
-- member_access and not roles, and nothing anywhere asked why. "Who made the
-- night porter an admin, and on whose say-so" had no answer.
--
-- The shape:
--   permission_changes   append-only ledger: actor, subject, what, before,
--                        after, reason
--   change_member_role   } run as the caller, so RLS and 0024 still decide
--   remove_member        } whether it is allowed; they carry the reason
--   set_section_access   a five-argument form that carries a reason
--
-- A signed-in user changing a role, removing a member or changing a grant
-- without a reason is refused. That is what makes the functions the only way
-- in, without rewriting 0024. Writes made by the system — the default grants
-- seeded for a new member, a membership created by sign-up or by accepting an
-- invitation, rows removed because the venue itself was deleted, and the
-- migrations and fixtures that run with no signed-in user — are logged with
-- a stated system reason instead of being refused.
-- ---------------------------------------------------------------------------

create table public.permission_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  at timestamptz not null default now(),
  actor_user_id uuid,
  actor_email text,
  subject_user_id uuid not null,
  change text not null check (change in ('JOINED', 'ROLE', 'REMOVED', 'GRANT', 'REVOKE')),
  section_code text,
  business_unit_id uuid,
  before_value text,
  after_value text,
  reason text not null check (length(btrim(reason)) > 0)
);
create index on public.permission_changes (org_id, at desc);
create index on public.permission_changes (org_id, subject_user_id, at desc);

comment on table public.permission_changes is
  'Every change to who may do what: role edits, removals, section grants and revokes. Append-only. See 0158.';

create or replace function public.permission_changes_append_only()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Deleting a whole venue takes its log with it (the FK cascades); nothing else may.
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.org_id) then
    return old;
  end if;
  raise exception 'the permission log is append-only: a change cannot be edited or removed';
end $$;
create trigger permission_changes_append_only
  before update or delete on public.permission_changes
  for each row execute function public.permission_changes_append_only();

alter table public.permission_changes enable row level security;
-- The people who can change access can read how it was changed.
create policy permission_changes_read on public.permission_changes
  for select to authenticated using (public.auth_is_admin(org_id));
revoke all on public.permission_changes from anon, authenticated;
grant select on public.permission_changes to authenticated;

/* The reason given for the change in progress, or null. */
create or replace function public.current_change_reason()
returns text language sql stable set search_path = '' as $$
  select nullif(btrim(coalesce(current_setting('hcos.change_reason', true), '')), '')
$$;

/*
 * Refuse a person's direct change with no reason. Runs before the write so a
 * refused change leaves nothing behind; the log row is written after it.
 */
create or replace function public.require_change_reason()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  -- The two tables name the venue differently; read it without naming the column
  -- the other table lacks (plpgsql would fail on the missing field).
  row_json jsonb := to_jsonb(coalesce(new, old));
  org uuid := coalesce(row_json ->> 'organization_id', row_json ->> 'org_id')::uuid;
begin
  if auth.uid() is null                                          -- no signed-in user: migration, fixture, job
     or pg_trigger_depth() > 1                                   -- written by another trigger (default grants)
     or not exists (select 1 from public.organizations o where o.id = org)   -- the venue is being deleted
     or (tg_table_name = 'organization_members' and tg_op = 'INSERT')        -- sign-up, invitation accepted
     or public.current_change_reason() is not null then
    return coalesce(new, old);
  end if;
  raise exception 'say why: a change to who may do what needs a reason'
    using errcode = 'check_violation',
          hint = 'Use change_member_role, remove_member or set_section_access with a reason.';
end $$;

create or replace function public.log_permission_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  why text := coalesce(public.current_change_reason(),
    case
      when auth.uid() is null then 'system change (no signed-in user)'
      when pg_trigger_depth() > 1 then 'default access for a new member'
      when tg_table_name = 'organization_members' and tg_op = 'INSERT' then 'joined the venue'
      else 'venue removed'
    end);
  actor_email text := nullif(lower(coalesce(auth.jwt() ->> 'email', '')), '');
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  r jsonb := coalesce(n, o);
  org uuid := coalesce(r ->> 'organization_id', r ->> 'org_id')::uuid;
  subject uuid := (r ->> 'user_id')::uuid;
begin
  if not exists (select 1 from public.organizations x where x.id = org) then
    return null;   -- cascade from a deleted venue: nothing left to log against
  end if;
  if tg_table_name = 'organization_members' then
    if tg_op = 'INSERT' then
      insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_user_id, change, after_value, reason)
      values (org, auth.uid(), actor_email, subject, 'JOINED', n ->> 'role', why);
    elsif tg_op = 'UPDATE' and (n ->> 'role') is distinct from (o ->> 'role') then
      insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_user_id, change, before_value, after_value, reason)
      values (org, auth.uid(), actor_email, subject, 'ROLE', o ->> 'role', n ->> 'role', why);
    elsif tg_op = 'DELETE' then
      insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_user_id, change, before_value, reason)
      values (org, auth.uid(), actor_email, subject, 'REMOVED', o ->> 'role', why);
    end if;
  else  -- member_access
    if tg_op = 'UPDATE' and (n ->> 'level') is not distinct from (o ->> 'level') then
      return null;
    end if;
    insert into public.permission_changes (org_id, actor_user_id, actor_email, subject_user_id, change,
                                           section_code, business_unit_id, before_value, after_value, reason)
    values (org, auth.uid(), actor_email, subject,
            case when tg_op = 'DELETE' then 'REVOKE' else 'GRANT' end,
            r ->> 'section_code', (r ->> 'business_unit_id')::uuid,
            o ->> 'level', n ->> 'level', why);
  end if;
  return null;
end $$;

create trigger organization_members_require_reason
  before update or delete on public.organization_members
  for each row execute function public.require_change_reason();
create trigger organization_members_log_change
  after insert or update or delete on public.organization_members
  for each row execute function public.log_permission_change();

create trigger member_access_require_reason
  before insert or update or delete on public.member_access
  for each row execute function public.require_change_reason();
create trigger member_access_log_change
  after insert or update or delete on public.member_access
  for each row execute function public.log_permission_change();

/*
 * The server functions. Security invoker on purpose: they add the reason and
 * nothing else, so whether the change is allowed is still decided by the
 * policies and by 0024's rules, exactly as before.
 */
create or replace function public.change_member_role(p_user uuid, p_role public.org_role, p_reason text)
returns void language plpgsql set search_path = '' as $$
declare home uuid := public.auth_default_org_id(); n int;
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why: a role change needs a reason' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.change_reason', p_reason, true);
  update public.organization_members set role = p_role
   where organization_id = home and user_id = p_user;
  get diagnostics n = row_count;
  perform set_config('hcos.change_reason', '', true);
  if n = 0 then
    raise exception 'that person is not a member here, or you may not change them' using errcode = 'insufficient_privilege';
  end if;
end $$;

create or replace function public.remove_member(p_user uuid, p_reason text)
returns void language plpgsql set search_path = '' as $$
declare home uuid := public.auth_default_org_id(); n int;
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why: removing somebody needs a reason' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.change_reason', p_reason, true);
  delete from public.organization_members where organization_id = home and user_id = p_user;
  get diagnostics n = row_count;
  perform set_config('hcos.change_reason', '', true);
  if n = 0 then
    raise exception 'that person is not a member here, or you may not remove them' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- A reason-carrying form of 0062's set_section_access, which it calls unchanged.
create or replace function public.set_section_access(
  p_user uuid, p_section text, p_level public.access_level, p_unit uuid, p_reason text)
returns void language plpgsql set search_path = '' as $$
begin
  if nullif(btrim(coalesce(p_reason, '')), '') is null then
    raise exception 'say why: an access change needs a reason' using errcode = 'check_violation';
  end if;
  perform set_config('hcos.change_reason', p_reason, true);
  perform public.set_section_access(p_user, p_section, p_level, p_unit);
  perform set_config('hcos.change_reason', '', true);
end $$;

revoke execute on function public.change_member_role(uuid, public.org_role, text),
  public.remove_member(uuid, text),
  public.set_section_access(uuid, text, public.access_level, uuid, text),
  public.require_change_reason(), public.log_permission_change(), public.current_change_reason()
  from public, anon;
grant execute on function public.change_member_role(uuid, public.org_role, text),
  public.remove_member(uuid, text),
  public.set_section_access(uuid, text, public.access_level, uuid, text),
  public.current_change_reason()
  to authenticated;
