-- ---------------------------------------------------------------------------
-- SRF-002, CST-003: a preparation cannot contain itself, at any depth
-- ---------------------------------------------------------------------------
-- 0001 refused only the direct case (a sub-recipe listing itself) and left the
-- rest to "application logic", which was never written. A demi-glace that
-- uses a jus that uses the demi-glace saved without complaint. The cascade
-- and the production explosion are cycle-safe (they stop at a depth of ten),
-- so nothing hung — but every cost and every prep quantity through that loop
-- was cut off at an arbitrary level and therefore wrong, silently.
--
-- So the loop is refused at save, by name, and the nesting depth a venue
-- allows becomes a setting. The setting is capped at ten because the views in
-- 0111 walk ten levels: a deeper chain would be allowed here and then
-- truncated there, which is the failure this migration exists to stop.
-- ---------------------------------------------------------------------------

alter table public.organizations
  add column if not exists max_preparation_depth int not null default 10
  constraint organizations_max_preparation_depth_range check (max_preparation_depth between 1 and 10);

comment on column public.organizations.max_preparation_depth is
  'How many levels of preparation-inside-preparation a dish may have. 1 means a preparation may not use another. Capped at 10 because the 0111 views walk ten levels. See 0157.';

create or replace function public.guard_preparation_nesting()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  parent_name text;
  child_name text;
  path text;
  levels_below int;
  levels_above int;
  allowed int;
begin
  if new.child_sub_recipe_id is null then
    return new;
  end if;

  -- Does the new child already reach the parent? Walk down from the child.
  with recursive down(id, path, depth) as (
    select new.child_sub_recipe_id, array[new.child_sub_recipe_id], 1
    union all
    select l.child_sub_recipe_id, d.path || l.child_sub_recipe_id, d.depth + 1
      from down d
      join public.sub_recipe_lines l on l.sub_recipe_id = d.id
     where l.child_sub_recipe_id is not null
       and not l.child_sub_recipe_id = any(d.path)   -- a loop already in the data must not hang this
       and d.depth < 50
  )
  select string_agg(s.name, ' → ' order by u.ord)
    into path
    from (select d.path from down d where d.id = new.sub_recipe_id limit 1) p,
         unnest(p.path) with ordinality as u(sid, ord)
    join public.sub_recipes s on s.id = u.sid;

  if path is not null or new.child_sub_recipe_id = new.sub_recipe_id then
    select name into parent_name from public.sub_recipes where id = new.sub_recipe_id;
    select name into child_name from public.sub_recipes where id = new.child_sub_recipe_id;
    raise exception '"%" cannot use "%": that would make it part of itself (% → %)',
      parent_name, child_name, parent_name, coalesce(path, parent_name)
      using errcode = 'check_violation',
            hint = 'A preparation can use another only if the other does not already use it, at any level.';
  end if;

  -- How deep would the longest chain through this line be?
  with recursive down(id, depth) as (
    select new.child_sub_recipe_id, 1
    union all
    select l.child_sub_recipe_id, d.depth + 1
      from down d join public.sub_recipe_lines l on l.sub_recipe_id = d.id
     where l.child_sub_recipe_id is not null and d.depth < 50
  )
  select max(depth) into levels_below from down;

  with recursive up(id, depth) as (
    select new.sub_recipe_id, 1
    union all
    select l.sub_recipe_id, u.depth + 1
      from up u join public.sub_recipe_lines l on l.child_sub_recipe_id = u.id
     where u.depth < 50
  )
  select max(depth) into levels_above from up;

  select o.max_preparation_depth into allowed
    from public.sub_recipes s join public.organizations o on o.id = s.org_id
   where s.id = new.sub_recipe_id;

  -- The chain counts the preparations in it: the parent and everything above,
  -- plus the child and everything below.
  if levels_above + levels_below > coalesce(allowed, 10) then
    select name into parent_name from public.sub_recipes where id = new.sub_recipe_id;
    select name into child_name from public.sub_recipes where id = new.child_sub_recipe_id;
    raise exception '"%" cannot use "%": that nests preparations % deep, and this venue allows %',
      parent_name, child_name, levels_above + levels_below, coalesce(allowed, 10)
      using errcode = 'check_violation',
            hint = 'Raise the nesting limit in settings, or use the inner preparation''s ingredients directly.';
  end if;

  return new;
end;
$$;

create trigger sub_recipe_lines_guard_nesting
  before insert or update of child_sub_recipe_id, sub_recipe_id on public.sub_recipe_lines
  for each row execute function public.guard_preparation_nesting();
