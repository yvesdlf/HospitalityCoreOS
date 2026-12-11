-- ---------------------------------------------------------------------------
-- ALG-002: a dish contains what its ingredients contain, and nobody can take
-- that off it
-- ---------------------------------------------------------------------------
-- Before this, "contains" on a recipe or preparation was whatever the screen
-- last sent. Two ways that went wrong, both tried against the demo before
-- writing this:
--
--   1. A product gained peanuts by a plain UPDATE (an import, another tab,
--      the API) and every dish using it still said it had none. The screen
--      re-derives on its own save; nothing else did.
--   2. UPDATE recipes SET allergens = '{}' on a dish with crustaceans in it
--      was accepted and committed. The spec's rule is that an inherited
--      allergen can be supplemented, never removed.
--
-- So the database now works out what a card contains from its lines, the way
-- 0171 already does for "may contain", at commit:
--
--   * anything a line brings in that the card does not list is added. That
--     is the cascade: a product change reaches every dish above it, through
--     any depth of preparations, whoever made the change.
--   * if the card does not list it because somebody took it off in this
--     transaction, the transaction is refused, naming the ingredient. Taking
--     the ingredient out is the way to take its allergen out.
--   * anything the card lists that no line brings in stays. That is a person
--     declaring more than the ingredients do (a fryer shared with fish), and
--     it is only ever removed by a person. Over-declaring is the safe error.
--
-- "With yield" in the ticket: a preparation contributes its allergens at any
-- quantity, however small its share of the batch. A trace is a presence.
--
-- Regulation (EU) 1169/2011 Art 9(1)(c) and Annex II: the declaration is of the
-- substances present, not of whoever last edited the dish.
-- ---------------------------------------------------------------------------

-- ── What a card's lines bring in ────────────────────────────────────────────

create or replace function public.derive_contains(p_type text, p_id uuid)
returns text[]
language sql
stable security definer
set search_path to ''
as $$
  -- Stored lists are already normalised (each table's normalise trigger), so
  -- this only normalises to be sure of what it compares, once per element.
  select coalesce(array_agg(distinct n order by n), '{}')
    from (
      select public.normalise_allergen(a) n from (
      select unnest(coalesce(p.allergens, s.allergens)) a
        from public.recipe_lines l
        left join public.products p on p.id = l.product_id
        left join public.sub_recipes s on s.id = l.sub_recipe_id
       where p_type = 'recipes' and l.recipe_id = p_id
      union all
      select unnest(coalesce(p.allergens, s.allergens))
        from public.sub_recipe_lines l
        left join public.products p on p.id = l.product_id
        left join public.sub_recipes s on s.id = l.child_sub_recipe_id
       where p_type = 'sub_recipes' and l.sub_recipe_id = p_id
    ) x
   where a is not null) y;
$$;

revoke all on function public.derive_contains(text, uuid) from public, anon, authenticated;

-- ── Remember what a person took off, until commit ───────────────────────────

/*
 * At the moment a card's allergens are written its lines may not be: a save
 * updates the header first and replaces the lines after (apply_cascade), so
 * a removal can only be judged at commit, against the lines as they end up.
 * Until then the removal is remembered for the transaction.
 */
create or replace function public.contains_note_removal()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
declare
  key text := 'hcos.contains_removed_' || replace(new.id::text, '-', '');
  removed text[];
begin
  removed := array(
    select unnest(coalesce(old.allergens, '{}'))
    except
    select public.normalise_allergen(a) from unnest(coalesce(new.allergens, '{}')) a);
  if cardinality(removed) > 0 then
    perform set_config(key,
      array_to_string(array(
        select distinct x from unnest(
          string_to_array(coalesce(nullif(current_setting(key, true), ''), ''), ',') || removed) x
         where x <> ''), ','),
      true);
  end if;
  return new;
end $$;

create trigger recipes_contains_note_removal before update of allergens on public.recipes
  for each row execute function public.contains_note_removal();
create trigger sub_recipes_contains_note_removal before update of allergens on public.sub_recipes
  for each row execute function public.contains_note_removal();

-- ── At commit: add what the lines bring, refuse what was taken off ──────────

create or replace function public.refresh_contains(p_type text, p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  derived text[] := public.derive_contains(p_type, p_id);
  listed text[];
  missing text[];
  taken_off text[];
  card_name text;
  source_name text;
  removed_key text := 'hcos.contains_removed_' || replace(p_id::text, '-', '');
begin
  if p_type = 'recipes' then
    select r.allergens, r.name into listed, card_name from public.recipes r where r.id = p_id;
  else
    select s.allergens, s.name into listed, card_name from public.sub_recipes s where s.id = p_id;
  end if;
  if not found then
    return;  -- deleted in this transaction
  end if;

  missing := array(
    select unnest(derived)
    except
    select unnest(coalesce(listed, '{}'))
    order by 1);

  taken_off := array(
    select unnest(missing)
    intersect
    select unnest(string_to_array(current_setting(removed_key, true), ','))
    order by 1);
  -- Judged now, against the lines as they are: a removal is not held against
  -- a line added by a later statement of the same transaction.
  perform set_config(removed_key, '', true);
  if cardinality(missing) = 0 then
    return;
  end if;
  if cardinality(taken_off) > 0 then
    select coalesce(p.name, s.name) into source_name
      from (select l.product_id, l.sub_recipe_id from public.recipe_lines l
             where p_type = 'recipes' and l.recipe_id = p_id
            union all
            select l.product_id, l.child_sub_recipe_id from public.sub_recipe_lines l
             where p_type = 'sub_recipes' and l.sub_recipe_id = p_id) l
      left join public.products p on p.id = l.product_id
      left join public.sub_recipes s on s.id = l.sub_recipe_id
     where taken_off[1] = any (array(select public.normalise_allergen(a)
                                       from unnest(coalesce(p.allergens, s.allergens)) a))
     limit 1;
    -- The screen shows the message and nothing else (data/_shared.ts fail),
    -- so what to do goes in it. A screen opened before the ingredient changed
    -- sends the old list on its next save, which reads as a removal: the
    -- refusal is right (the dish does contain it), and this says why it came.
    raise exception '% contains % through %, so it cannot be taken off the card. If you did not take it off, that ingredient changed since this page was opened: reload it.',
      card_name, lower(replace(array_to_string(taken_off, ', '), '_', ' ')), coalesce(source_name, 'an ingredient')
      using errcode = 'check_violation',
            hint = 'Remove that ingredient, or correct the ingredient''s own declaration.';
  end if;

  -- The cascade. The card's own row update fires its triggers, which carry
  -- this on to every card above it.
  if p_type = 'recipes' then
    update public.recipes r
       set allergens = array(select distinct x from unnest(coalesce(r.allergens, '{}') || missing) x order by 1)
     where r.id = p_id;
  else
    update public.sub_recipes s
       set allergens = array(select distinct x from unnest(coalesce(s.allergens, '{}') || missing) x order by 1)
     where s.id = p_id;
  end if;
end $$;

revoke all on function public.refresh_contains(text, uuid) from public, anon, authenticated;

/*
 * Contains first, then may-contain: a dish that has just gained milk outright
 * must not keep warning of milk traces. Every path that refreshes may-contain
 * (a line, a card's own row, a preparation's parents, a product's users) now
 * refreshes contains on the way, so the two cannot disagree about which cards
 * they looked at. Otherwise the body is 0171's.
 */
create or replace function public.refresh_may_contain(p_type text, p_id uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  derived text[];
begin
  perform public.refresh_contains(p_type, p_id);
  derived := public.derive_may_contain(p_type, p_id);
  if p_type = 'recipes' then
    update public.recipes r set may_contain = derived
     where r.id = p_id
       and r.may_contain is distinct from array(select unnest(derived) except select unnest(r.allergens) order by 1);
  else
    update public.sub_recipes s set may_contain = derived
     where s.id = p_id
       and s.may_contain is distinct from array(select unnest(derived) except select unnest(s.allergens) order by 1);
  end if;
end $function$;

-- A product's own allergens now travel too, not only its may-contain.
drop trigger products_may_contain on public.products;
create constraint trigger products_may_contain after update of may_contain, allergens on public.products
  deferrable initially deferred for each row
  when (old.allergens is distinct from new.allergens or old.may_contain is distinct from new.may_contain)
  execute function public.may_contain_on_commit();

/*
 * A card's own row refreshed its lists on every update that named the
 * allergens column, changed or not, and every save names it: a thousand-dish
 * save paid for a thousand derivations that found nothing new. Only an insert,
 * or an update that actually moves either list, needs one now.
 */
drop trigger recipes_may_contain on public.recipes;
create constraint trigger recipes_may_contain after insert on public.recipes
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger recipes_may_contain_moved after update of may_contain, allergens on public.recipes
  deferrable initially deferred for each row
  when (old.allergens is distinct from new.allergens or old.may_contain is distinct from new.may_contain)
  execute function public.may_contain_on_commit();
drop trigger sub_recipes_may_contain on public.sub_recipes;
create constraint trigger sub_recipes_may_contain after insert on public.sub_recipes
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger sub_recipes_may_contain_moved after update of may_contain, allergens on public.sub_recipes
  deferrable initially deferred for each row
  when (old.allergens is distinct from new.allergens or old.may_contain is distinct from new.may_contain)
  execute function public.may_contain_on_commit();

/*
 * 0171's may-contain derivation normalised each element twice (once to
 * aggregate, once to order); the same shape as derive_contains above, so a
 * card's lines are normalised once per list. Same result: the benchmark in
 * supabase/bench and 109, 112 and 113 compare it.
 */
create or replace function public.derive_may_contain(p_type text, p_id uuid)
returns text[]
language sql
stable security definer
set search_path to ''
as $$
  select coalesce(array_agg(distinct n order by n), '{}')
    from (
      select public.normalise_allergen(a) n from (
      select unnest(coalesce(p.may_contain, s.may_contain)) a
        from public.recipe_lines l
        left join public.products p on p.id = l.product_id
        left join public.sub_recipes s on s.id = l.sub_recipe_id
       where p_type = 'recipes' and l.recipe_id = p_id
      union all
      select unnest(coalesce(p.may_contain, s.may_contain))
        from public.sub_recipe_lines l
        left join public.products p on p.id = l.product_id
        left join public.sub_recipes s on s.id = l.child_sub_recipe_id
       where p_type = 'sub_recipes' and l.sub_recipe_id = p_id
      ) x) y;
$$;
