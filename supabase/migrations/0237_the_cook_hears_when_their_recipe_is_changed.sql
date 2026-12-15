-- ---------------------------------------------------------------------------
-- AUD-006: the person who wrote a recipe is told when somebody else edits it
-- ---------------------------------------------------------------------------
-- "Owner" is whoever created the recipe, read from the field audit (0126):
-- its INSERT row names them. The recipes table has no owner column, and the
-- audit is the record nobody can rewrite, so it is the better witness. A
-- recipe from before the audit, or from the seed, has no known author and
-- tells nobody: no notice is better than one to the wrong person.
--
-- What counts as an edit: the recipe's own fields, and its ingredient lines.
-- Not:
--   - a status change on its own (approving a recipe is the approver's
--     job, and 0160 already records it);
--   - a change made by another trigger (pg_trigger_depth() > 1): a product's
--     allergens rolling up into the dish is not somebody editing the dish,
--     and would tell the cook "the buyer changed your recipe".
-- One unread notice per recipe and person at a time, so a chef making
-- twenty small fixes is one notice, not twenty; it is sent again once read.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('RECIPE_EDITED', 'RECIPES', 'Somebody else changed a recipe you wrote (0237).')
on conflict (kind) do nothing;

create or replace function public.recipe_author(p_recipe uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select f.changed_by from public.field_changes f
   where f.table_name = 'recipes' and f.record_id = p_recipe and f.action = 'INSERT' and f.changed_by is not null
   order by f.changed_at limit 1;
$$;
revoke all on function public.recipe_author(uuid) from public, anon, authenticated;

create or replace function public.tell_recipe_author(p_recipe uuid, p_what text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  author uuid := public.recipe_author(p_recipe);
  r record;
  editor text := coalesce(auth.jwt() ->> 'email', 'someone');
begin
  if author is null or author = auth.uid() or auth.uid() is null then
    return;
  end if;
  select id, org_id, name into r from public.recipes where id = p_recipe;
  if r.id is null then
    return;
  end if;
  -- Still a member of this venue: somebody who has left is not told.
  if not exists (select 1 from public.organization_members m where m.organization_id = r.org_id and m.user_id = author) then
    return;
  end if;
  if exists (select 1 from public.notifications n
              where n.kind = 'RECIPE_EDITED' and n.entity_id = p_recipe
                and n.audience_user_id = author and n.read_at is null) then
    return;
  end if;
  insert into public.notifications (org_id, kind, subject, body, entity_type, entity_id, audience_user_id)
  values (r.org_id, 'RECIPE_EDITED', format('%s changed your recipe %s', editor, r.name),
          format('%s changed %s of %s. The recipe''s history shows each change.', editor, p_what, r.name),
          'recipe', p_recipe, author);
end;
$$;
revoke all on function public.tell_recipe_author(uuid, text) from public, anon, authenticated;

create or replace function public.recipe_edited_notice()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  changed text;
begin
  if pg_trigger_depth() > 1 then
    return null;
  end if;
  if tg_table_name = 'recipes' then
    select string_agg(replace(k, '_', ' '), ', ' order by k) into changed
      from jsonb_each(to_jsonb(new)) n(k, v)
     where k not in ('updated_at', 'version', 'status', 'created_at')
       and v is distinct from (to_jsonb(old) -> k);
    if changed is null then
      return null;
    end if;
    perform public.tell_recipe_author(new.id, changed);
  else
    perform public.tell_recipe_author(coalesce(new.recipe_id, old.recipe_id), 'the ingredients');
  end if;
  return null;
end;
$$;

create trigger recipes_zz_tell_author after update on public.recipes
  for each row execute function public.recipe_edited_notice();
create trigger recipe_lines_zz_tell_author after insert or update or delete on public.recipe_lines
  for each row execute function public.recipe_edited_notice();
