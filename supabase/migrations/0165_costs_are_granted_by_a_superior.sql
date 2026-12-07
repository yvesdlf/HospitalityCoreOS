-- ---------------------------------------------------------------------------
-- IAM-003, part 1 · Costs and prices are a section of their own, and the
-- person who grants it is the one you report to
-- ---------------------------------------------------------------------------
-- Until now what a product costs to buy, and what a dish costs to make, sat in
-- the same rows as its name and its allergens, which every member of the venue
-- reads. RLS filters rows, not columns, so the only way to let a cook read a
-- recipe and not its cost is to put the cost somewhere else and guard that.
-- 0166 moves the figures. This migration creates the guard they move behind.
--
-- Decision (yves, 2026-12-07): who may see and edit costs is decided by the
-- person's direct superior in the hierarchy. The hierarchy that exists is
-- `employees.manager_id`, and a member is linked to their employee record by
-- `employees.user_id`. So a grant of COSTS to somebody may be written by:
--
--   * the person their employee record reports to, or
--   * an owner of the venue, who is the top of every line of reporting and
--     the only one who can grant to somebody with no manager recorded.
--
-- An administrator who is neither is refused. Holding Administration lets you
-- run the access grid; it does not make you somebody's boss.
--
-- Three more rules, each the shape of a known escape:
--
--   * Nobody writes their own grant, superior or not. A manager_id pointing at
--     yourself would otherwise be a self-service door.
--   * Nobody grants more than they hold. A sous chef with READ cannot hand a
--     commis WRITE; the owner holds WRITE implicitly.
--   * On an UPDATE that changes whose grant it is, the caller must be entitled
--     to both people — the same reasoning 0062 used for moving a row between
--     units.
--
-- Whoever writes `employees.manager_id` therefore decides who may grant. That
-- is the People section's write, which is already guarded, and it is the right
-- place for the question "who does this person report to".
-- ---------------------------------------------------------------------------

-- ── 1 · Two properties of a section, as data ───────────────────────────────

/*
 * `seeded_by_role` replaces the `when s.code = 'PAY'` special case in
 * `seed_member_access`. A second section that nobody gets by role was about
 * to need a second special case, and a list that lives in a function body is
 * exactly the shape AGENTS.md §2 warns about: the next rewrite drops a line.
 */
alter table public.app_sections
  add column if not exists seeded_by_role boolean not null default true,
  add column if not exists granted_by_superior boolean not null default false;

comment on column public.app_sections.seeded_by_role is
  'false: joining a venue never grants this section; a person must. Pay and Costs.';
comment on column public.app_sections.granted_by_superior is
  'true: only the member''s direct superior (employees.manager_id) or an owner may grant it.';

update public.app_sections set seeded_by_role = false where code = 'PAY';

insert into public.app_sections
  (code, name, description, sort_order, is_core, scopes_by_unit,
   seeded_by_role, granted_by_superior)
values
  ('COSTS', 'Costs and prices',
   'What things cost: supplier and product prices, and the cost and margin of every dish and preparation. Granted by the person someone reports to.',
   12, false, false, false, true)
on conflict (code) do nothing;

-- A plan that sells recipes sells their costing; the section is new, not the
-- feature.
insert into public.plan_sections (plan_code, section_code)
select ps.plan_code, 'COSTS'
  from public.plan_sections ps
 where ps.section_code = 'RECIPES'
on conflict do nothing;

-- ── 2 · Joining grants by role, except where it may not ────────────────────

/*
 * Rewritten in full, because the change is the loop's condition and nothing
 * else. Every other branch is 0081's text unchanged; `13_pay.sql` and
 * `102_who_may_do_what_by_role.sql` are the checks that would see one lost.
 */
create or replace function public.seed_member_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  lvl public.access_level;
begin
  if new.role = 'OWNER' then
    return new;
  end if;

  -- These are defaults written for the person just admitted, not an edit
  -- of somebody's access. The grid's guard accepts exactly these rows, for
  -- this person, in this transaction (0081).
  perform set_config('ccos.seeding_access_for', new.user_id::text, true);

  for s in select code, seeded_by_role from public.app_sections loop
    lvl := case
      -- Pay (0064) and Costs (0165) are granted by a person, never by a role.
      when not s.seeded_by_role then 'NONE'::public.access_level
      when new.role = 'ADMIN' then 'WRITE'::public.access_level
      when new.role = 'CHEF' then
        case
          when s.code = 'ADMIN' then 'NONE'::public.access_level
          when s.code = 'PARAMETERS' then 'READ'::public.access_level
          else 'WRITE'::public.access_level
        end
      else
        case
          when s.code in ('ADMIN', 'HR_CASES') then 'NONE'::public.access_level
          else 'READ'::public.access_level
        end
    end;

    if lvl <> 'NONE' then
      insert into public.member_access (org_id, user_id, section_code, level)
      values (new.organization_id, new.user_id, s.code, lvl)
      on conflict (org_id, user_id, section_code) where business_unit_id is null
        do nothing;
    end if;
  end loop;
  return new;
end;
$$;

-- ── 3 · Who somebody reports to ────────────────────────────────────────────

/*
 * The member whose employee record `p_user`'s employee record reports to, in
 * this venue. Null when either person has no employee record, the record has
 * no manager, or the manager has no account.
 *
 * Both records are looked up in `p_org`. An employee row in another venue
 * that happens to carry the same user is a different job with a different
 * boss.
 */
create or replace function public.direct_superior_of(p_org uuid, p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select boss.user_id
    from public.employees e
    join public.employees boss on boss.id = e.manager_id and boss.org_id = p_org
   where e.org_id = p_org
     and e.user_id = p_user
     and boss.user_id is not null
   limit 1;
$$;

grant execute on function public.direct_superior_of(uuid, uuid) to authenticated;

-- ── 4 · The grid's guard ───────────────────────────────────────────────────

/*
 * Rewritten in full; the Administration branch is 0081's text unchanged.
 *
 * The superior branch does not *add* to the Administration check, it replaces
 * it. Requiring both would mean a head chef could not grant their own sous
 * chef costing without also being able to rewrite everybody's access, which
 * is the opposite of the decision.
 */
create or replace function public.guard_member_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  row_org uuid := coalesce(new.org_id, old.org_id);
  row_unit uuid := coalesce(new.business_unit_id, old.business_unit_id);
  section text := coalesce(new.section_code, old.section_code);
  by_superior boolean;
  caller uuid := auth.uid();
  is_owner boolean;
  target uuid;
  held public.access_level;
begin
  if caller is null then
    return coalesce(new, old);
  end if;
  if tg_op = 'INSERT'
     and current_setting('ccos.seeding_access_for', true) = new.user_id::text then
    return new;
  end if;
  -- The grants of somebody leaving the venue go with them (§5).
  if tg_op = 'DELETE'
     and current_setting('hcos.removing_member', true) = old.user_id::text then
    return old;
  end if;

  select s.granted_by_superior into by_superior
    from public.app_sections s where s.code = section;

  -- A row moved from one section to another is judged as both.
  if tg_op = 'UPDATE' and new.section_code is distinct from old.section_code then
    if exists (select 1 from public.app_sections s
                where s.code in (new.section_code, old.section_code)
                  and s.granted_by_superior) then
      raise exception 'a grant cannot be moved into or out of %',
        (select s.name from public.app_sections s
          where s.code in (new.section_code, old.section_code)
            and s.granted_by_superior limit 1)
        using hint = 'Remove the grant and add a new one.';
    end if;
  end if;

  if not coalesce(by_superior, false) then
    if not public.can_write_section('ADMIN', row_org, row_unit) then
      raise exception 'you do not have edit access to Administration'
        using hint = 'Ask an administrator for edit rights to this section.';
    end if;
    return coalesce(new, old);
  end if;

  is_owner := exists (
    select 1 from public.organization_members m
     where m.organization_id = row_org and m.user_id = caller and m.role = 'OWNER');

  /*
   * Taking access away is not what the rule guards. Removing somebody from
   * the venue, or making them a viewer (0163 lowers their WRITE to READ),
   * runs through this guard for every grant they hold, and an administrator
   * who could do both before 0165 must still be able to: otherwise a member
   * nobody's superior is around to downgrade keeps their costing until one
   * is. So a removal, or a lowering of the same grant, is accepted from the
   * superior, an owner, or anybody who may write Administration.
   */
  if tg_op = 'DELETE'
     or (tg_op = 'UPDATE'
         and new.user_id = old.user_id
         and new.business_unit_id is not distinct from old.business_unit_id
         and new.level < old.level) then
    if is_owner
       or public.can_write_section('ADMIN', row_org, row_unit)
       or public.direct_superior_of(row_org, old.user_id) = caller then
      return coalesce(new, old);
    end if;
  end if;

  for target in
    select distinct u from unnest(array[new.user_id, old.user_id]) as u where u is not null
  loop
    if target = caller then
      raise exception 'nobody can change their own access to %',
        (select s.name from public.app_sections s where s.code = section)
        using hint = 'The person you report to grants it.';
    end if;
    if not is_owner
       and public.direct_superior_of(row_org, target) is distinct from caller then
      raise exception 'only the person they report to, or an owner, can change access to %',
        (select s.name from public.app_sections s where s.code = section)
        using hint = 'Set who they report to in People, or ask an owner.';
    end if;
  end loop;

  -- Granting, not removing: a superior who has lost the grant themselves may
  -- still take it away from somebody below them.
  if tg_op <> 'DELETE' and new.level <> 'NONE' then
    held := public.auth_section_level(section, row_org, row_unit);
    if held < new.level then
      raise exception 'you cannot grant % access to % when you hold %',
        lower(new.level::text),
        (select s.name from public.app_sections s where s.code = section),
        lower(held::text)
        using hint = 'Nobody can grant more than they have.';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

-- ── 5 · Somebody who leaves takes their grants with them ───────────────────

/*
 * Removing a member deleted their membership and left every row of theirs in
 * member_access. Nothing read them while they were out, because every policy
 * also asks for the venue. But admitting them again seeds by role with
 * `on conflict do nothing`, so the old rows came back to life: a cook removed
 * and re-invited would return holding the Costs (or Pay) their previous
 * superior had granted, with nobody having granted it this time. Found
 * writing 104's removal check, which expected the grants gone and found 20.
 *
 * The deletes are the venue's, not the remover's: an administrator removing
 * somebody is not thereby their superior, so the guard is told this one
 * person's rows are leaving, the same way 0081 tells it who is being seeded.
 * The reason the removal carried (0158) is the reason logged for each revoke.
 */
create or replace function public.forget_member_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform set_config('hcos.removing_member', old.user_id::text, true);
  delete from public.member_access
   where org_id = old.organization_id and user_id = old.user_id;
  perform set_config('hcos.removing_member', '', true);
  return null;
end;
$$;

create trigger organization_members_forget_access
  after delete on public.organization_members
  for each row execute function public.forget_member_access();
