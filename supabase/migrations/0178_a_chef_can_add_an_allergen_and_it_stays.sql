-- ---------------------------------------------------------------------------
-- ALG-002: a chef can add an allergen to a dish, and it stays
-- ---------------------------------------------------------------------------
-- yves, 12 December: "dish should keep its own allergen which is auto
-- populated from product level and can be modified by chef if needed".
--
-- Until now a dish had one list. 0175 fills it from the ingredients and
-- refuses taking off anything an ingredient brings. But an allergen a chef
-- added by hand (fish from a shared fryer, a garnish not costed as a line)
-- lived in the same list, and the screen's re-cost writes the list it works
-- out from the lines. So the next price change took the fish off, and 113
-- recorded that as a gap.
--
-- Now a dish and a preparation each keep a second list, declared_allergens:
-- what a person said it contains. The list on the card (allergens) is always
-- the ingredients' allergens and the declared ones together.
--
--   - A write to allergens cannot drop a declared one: whoever sends the
--     list worked out from the lines gets the declared ones back.
--   - Taking one off declared_allergens takes it off the card too, unless an
--     ingredient brings it; then 0175 refuses, as before. Modifying means
--     adding to what the ingredients bring, never denying it (1169/2011
--     Art 21: an allergen present in an ingredient is declared).
--   - Only declared_allergens records a person's addition. An allergen that
--     reaches allergens by another route is not taken as declared, because
--     the screen sends a newly added line's allergens that way too, and
--     those must go when the line goes.
--
-- Existing cards: anything on the card that its ingredients do not bring is
-- taken as declared, since nothing else could have put it there. Some of it
-- may be stale (a line removed and the card never re-costed); keeping a
-- stale allergen errs toward declaring, which is the safe side.
-- ---------------------------------------------------------------------------

alter table public.recipes     add column declared_allergens text[] not null default '{}';
alter table public.sub_recipes add column declared_allergens text[] not null default '{}';

comment on column public.recipes.declared_allergens is
  'Allergens a person added by hand. Always also in allergens; survives a re-cost.';
comment on column public.sub_recipes.declared_allergens is
  'Allergens a person added by hand. Always also in allergens; survives a re-cost.';

-- Before the trigger below exists, so the backfill is a plain write.
update public.recipes r
   set declared_allergens = array(
         select distinct public.normalise_allergen(a) from unnest(r.allergens) a
         except select unnest(public.derive_contains('recipes', r.id))
         order by 1)
 where cardinality(r.allergens) > 0
   and exists (select unnest(r.allergens) except select unnest(public.derive_contains('recipes', r.id)));
update public.sub_recipes s
   set declared_allergens = array(
         select distinct public.normalise_allergen(a) from unnest(s.allergens) a
         except select unnest(public.derive_contains('sub_recipes', s.id))
         order by 1)
 where cardinality(s.allergens) > 0
   and exists (select unnest(s.allergens) except select unnest(public.derive_contains('sub_recipes', s.id)));

create or replace function public.merge_declared_allergens()
returns trigger
language plpgsql
set search_path to ''
as $$
declare
  dropped text[] := '{}';
begin
  -- Nearly every write in a cascade is to a card nobody declared anything
  -- on: nothing to merge, and the allergens are normalised by their own
  -- trigger. Returning here keeps the thousand-dish cascade inside its ten
  -- seconds (supabase/bench).
  if cardinality(new.declared_allergens) = 0
     and (tg_op = 'INSERT' or cardinality(old.declared_allergens) = 0) then
    return new;
  end if;
  new.declared_allergens := array(
    select distinct public.normalise_allergen(a)
      from unnest(coalesce(new.declared_allergens, '{}')) a
     where nullif(btrim(a), '') is not null
     order by 1);
  if tg_op = 'UPDATE' then
    dropped := array(select unnest(old.declared_allergens)
                     except select unnest(new.declared_allergens));
  end if;
  -- A dropped one that an ingredient brings comes back at commit, and 0175
  -- refuses the save if this same write also took it off the card.
  new.allergens := array(
    select distinct x from (
      select public.normalise_allergen(a) x from unnest(coalesce(new.allergens, '{}')) a
       where nullif(btrim(a), '') is not null
      except select unnest(dropped)
      union
      select unnest(new.declared_allergens)) y
     order by 1);
  return new;
end $$;

-- Sorts after *_contains_note_removal, so 0175 judges what the writer sent
-- rather than what this puts back.
create trigger recipes_declared_allergens before insert or update on public.recipes
  for each row execute function public.merge_declared_allergens();
create trigger sub_recipes_declared_allergens before insert or update on public.sub_recipes
  for each row execute function public.merge_declared_allergens();

-- A write that changes only declared_allergens changes allergens through
-- the trigger above, and `update of allergens` does not fire for a column
-- a trigger set. So the cascade upward listens for declared_allergens too.
drop trigger recipes_may_contain_moved on public.recipes;
create constraint trigger recipes_may_contain_moved
  after update of may_contain, allergens, declared_allergens on public.recipes
  deferrable initially deferred for each row
  when (old.allergens is distinct from new.allergens or old.may_contain is distinct from new.may_contain)
  execute function public.may_contain_on_commit();
drop trigger sub_recipes_may_contain_moved on public.sub_recipes;
create constraint trigger sub_recipes_may_contain_moved
  after update of may_contain, allergens, declared_allergens on public.sub_recipes
  deferrable initially deferred for each row
  when (old.allergens is distinct from new.allergens or old.may_contain is distinct from new.may_contain)
  execute function public.may_contain_on_commit();
