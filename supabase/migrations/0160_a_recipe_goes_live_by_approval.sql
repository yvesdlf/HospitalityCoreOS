-- ---------------------------------------------------------------------------
-- RCP-004: the recipe status workflow is the database's, not the screen's
-- ---------------------------------------------------------------------------
-- engine/status-workflow.ts holds the rules: no draft straight onto the menu,
-- nothing live without a price, ingredients, a name and a method, and only an
-- owner or admin approves. Every one of them ran in the browser. The status
-- itself was a plain column, so `update recipes set status = 'ACTUAL'` from
-- anybody with Recipes edit rights put an unpriced draft on the menu, its food
-- cost reported as 0%. Nobody-approves-their-own-work did not exist for
-- recipes at all: an admin could submit a dish and approve it a second later.
--
-- And the history was the client's to write. The screen changed the status
-- and then, separately and without waiting, inserted a row into
-- recipe_status_events, so a failed or skipped insert left a live dish with no
-- record of who put it there.
--
-- Now:
--   recipes_status_workflow   before insert or update: the transition must be
--                             one the workflow allows; going live needs the
--                             content, the authority in approval_policies
--                             (document type RECIPE) and somebody other than
--                             the person who submitted it
--   recipes_status_logged     after: writes the status event itself
--   set_recipe_status         carries a note; the screen calls it and waits
--
-- Approval authority comes from approval_policies, the same table purchasing
-- reads: a venue that adds a RECIPE row changes who approves recipes the way
-- it changes who approves orders. With no row the rule is ADMIN, which is what
-- the screen required. No row is seeded: Purchasing's settings list every
-- policy row as an order threshold awaiting confirmation (0150), and a recipe
-- has no amount to put a threshold on.
--
-- Writes with no signed-in user (the seed, migrations, imports run at the
-- console) are not checked: there is nobody to hold to the workflow, and the
-- demo seed creates live dishes directly.
-- ---------------------------------------------------------------------------

/* The transitions, as data the function and the tests both read. Kept in step
   with TRANSITIONS in engine/status-workflow.ts. */
create or replace function public.recipe_status_allowed(p_from public.recipe_status, p_to public.recipe_status)
returns boolean language sql immutable set search_path = '' as $$
  select (p_from::text, p_to::text) in (
    ('NEW', 'PENDING'), ('NEW', 'DISCONTINUED'),
    ('PENDING', 'ACTUAL'), ('PENDING', 'NEW'), ('PENDING', 'DISCONTINUED'),
    ('ACTUAL', 'UPDATE'), ('ACTUAL', 'DISCONTINUED'),
    ('UPDATE', 'ACTUAL'), ('UPDATE', 'DISCONTINUED'),
    ('DISCONTINUED', 'NEW'), ('DISCONTINUED', 'ACTUAL'))
$$;

create or replace function public.recipe_status_workflow()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  missing text[] := '{}';
  caller_role public.org_role;
  needed public.org_role;
  submitter uuid;
  rank_of jsonb := '{"VIEWER":0,"CHEF":1,"ADMIN":2,"OWNER":3}'::jsonb;
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    -- A copy of a live dish, or an import, is a new piece of work: it is
    -- reviewed before it is sold, like any other.
    if new.status not in ('NEW', 'PENDING') then
      raise exception 'a new recipe starts as a draft'
        using errcode = 'check_violation',
              hint = 'Save it as a draft, then send it for approval.';
    end if;
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  -- RCP-BR-010: no draft straight onto the menu, and no move the workflow
  -- does not have.
  if not public.recipe_status_allowed(old.status, new.status) then
    raise exception 'a % recipe cannot go straight to %', lower(old.status::text), lower(new.status::text)
      using errcode = 'check_violation',
            hint = case when old.status = 'NEW' and new.status = 'ACTUAL'
                        then 'Send it for approval first; somebody else approves it.' end;
  end if;

  if new.status <> 'ACTUAL' then
    return new;
  end if;

  -- Archived is not a dead end, because a seasonal dish comes back. But it
  -- must not be a side door: draft, archive, restore would put a dish nobody
  -- reviewed on the menu in two moves. Only a dish that was live before may
  -- return straight to the menu. Anything else goes back to draft. A live dish
  -- from before 0160 has no events, but archiving it now logs ACTUAL as where
  -- it came from.
  if old.status = 'DISCONTINUED' and not exists (
       select 1 from public.recipe_status_events e
        where e.recipe_id = new.id
          and (e.to_status = 'ACTUAL' or e.from_status in ('ACTUAL', 'UPDATE'))) then
    raise exception 'this recipe has never been approved onto the menu'
      using errcode = 'check_violation',
            hint = 'Bring it back as a draft and send it for approval.';
  end if;

  -- RCP-BR-009 and the method rule from status-workflow.ts. Without a price
  -- the food cost is reported as 0%, a dish that looks perfectly profitable.
  if coalesce(new.menu_price, 0) <= 0 then missing := missing || 'a selling price'::text; end if;
  if not exists (select 1 from public.recipe_lines l where l.recipe_id = new.id) then
    missing := missing || 'at least one ingredient'::text;
  end if;
  if btrim(coalesce(new.name, '')) = '' then missing := missing || 'a name'::text; end if;
  if coalesce(cardinality(new.method), 0) = 0 then missing := missing || 'a method'::text; end if;
  if cardinality(missing) > 0 then
    raise exception 'needs % before it can go on the menu', array_to_string(missing, ', ')
      using errcode = 'check_violation';
  end if;

  select m.role into caller_role from public.organization_members m
   where m.organization_id = new.org_id and m.user_id = auth.uid();
  select p.required_role into needed from public.approval_policies p
   where p.org_id = new.org_id and p.document_type = 'RECIPE'
   order by p.min_amount desc limit 1;
  needed := coalesce(needed, 'ADMIN');
  if caller_role is null
     or (rank_of ->> caller_role::text)::int < (rank_of ->> needed::text)::int then
    raise exception 'approving a recipe onto the menu requires the % role', needed
      using errcode = 'insufficient_privilege',
            hint = 'Approval authority is set by the venue''s approval policy.';
  end if;

  -- Nobody approves their own work. The submitter is whoever moved it into
  -- the state it is being approved out of. A dish coming back from the
  -- archive was approved once already and has no submission to check against.
  if old.status in ('PENDING', 'UPDATE') then
    select e.actor_id into submitter from public.recipe_status_events e
     where e.recipe_id = new.id and e.to_status = old.status::text
     order by e.created_at desc, e.id desc limit 1;
    if submitter = auth.uid() then
      raise exception 'the person who sent this recipe for approval cannot approve it'
        using errcode = 'insufficient_privilege',
              hint = 'Segregation of duties: ask someone else to approve.';
    end if;
  end if;
  return new;
end $$;

create trigger recipes_status_workflow
  before insert or update of status on public.recipes
  for each row execute function public.recipe_status_workflow();

/* The history is written by the database, so a status change without a
   record of who made it cannot happen. */
create or replace function public.log_recipe_status()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return null;
  end if;
  insert into public.recipe_status_events (org_id, recipe_id, from_status, to_status, note)
  values (new.org_id, new.id,
          case when tg_op = 'UPDATE' then old.status::text end,
          new.status::text,
          nullif(btrim(coalesce(current_setting('hcos.status_note', true), '')), ''));
  return null;
end $$;

create trigger recipes_status_logged
  after insert or update of status on public.recipes
  for each row execute function public.log_recipe_status();

/*
 * Security invoker: Recipes edit rights and the workflow above decide. It
 * exists to carry the note and to fail loudly; a direct update still works
 * and is held to the same rules.
 */
create or replace function public.set_recipe_status(p_recipe uuid, p_status public.recipe_status, p_note text default null)
returns void language plpgsql set search_path = '' as $$
declare n int;
begin
  perform set_config('hcos.status_note', coalesce(p_note, ''), true);
  update public.recipes set status = p_status where id = p_recipe;
  get diagnostics n = row_count;
  perform set_config('hcos.status_note', '', true);
  if n = 0 then
    raise exception 'that recipe is not here, or you may not change it' using errcode = 'insufficient_privilege';
  end if;
end $$;

revoke execute on function public.recipe_status_workflow(), public.log_recipe_status() from public, anon, authenticated;
revoke execute on function public.set_recipe_status(uuid, public.recipe_status, text) from public, anon;
grant execute on function public.set_recipe_status(uuid, public.recipe_status, text) to authenticated;
grant execute on function public.recipe_status_allowed(public.recipe_status, public.recipe_status) to authenticated;
