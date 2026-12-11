-- ---------------------------------------------------------------------------
-- A dish with a history is archived, not deleted
-- ---------------------------------------------------------------------------
-- The same defect as 0176, found by looking for it there. As the venue's
-- owner, through row security, deleting a dish that had been sold succeeded
-- and the foreign keys cascaded away its sales lines, its production plan
-- lines and its status history (recipe_status_events, which 0160 made the
-- record of who moved a dish and when, with no update or delete grant).
-- Incidents against it were kept with no dish.
--
-- So a dish is refused deletion once it has been sold, planned for
-- production, named in an incident, or moved off the status it was created
-- in. The creation event alone does not count: every dish has one, and a
-- dish made by mistake a minute ago (or by an import being undone) should
-- still be removable. Menu items already refuse by foreign key.
--
-- The way out is the one the app already offers: Discontinued.
-- ---------------------------------------------------------------------------

create or replace function public.recipe_history_tables()
returns text[]
language sql
immutable
set search_path to ''
as $$
  select array['sales_lines', 'production_plan_lines', 'incidents'];
$$;

create or replace function public.recipe_keep_history()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  t text;
  found_in text;
begin
  -- An organisation being deleted takes its dishes with it (see 0176).
  if not exists (select 1 from public.organizations where id = old.org_id) then
    return old;
  end if;
  perform 1 from public.recipes where id = old.id for update;
  foreach t in array public.recipe_history_tables() loop
    execute format('select 1 from public.%I where recipe_id = $1 limit 1', t)
      into found_in using old.id;
    if found_in is not null then
      raise exception '% has a history (%), so it cannot be deleted. Archive it instead: set it to Discontinued, and it stays out of the lists and keeps its records.',
        old.name, replace(t, '_', ' ')
        using errcode = 'restrict_violation';
    end if;
  end loop;
  if exists (select 1 from public.recipe_status_events
              where recipe_id = old.id and from_status is not null) then
    raise exception '% has a status history, so it cannot be deleted. Archive it instead: set it to Discontinued, and it stays out of the lists and keeps its records.',
      old.name
      using errcode = 'restrict_violation';
  end if;
  return old;
end $$;

revoke all on function public.recipe_keep_history() from public, anon, authenticated;

create trigger recipes_keep_history before delete on public.recipes
  for each row execute function public.recipe_keep_history();
