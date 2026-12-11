-- ---------------------------------------------------------------------------
-- ALG-001 · Three declared states per allergen, and allergens a venue adds
-- ---------------------------------------------------------------------------
-- Regulation 1169/2011 makes "contains" mandatory (Art 9(1)(c), Annex II)
-- and leaves "may contain" to the operator (Art 36(3)(a), precautionary
-- labelling). A "free from" claim is voluntary information that must not
-- mislead (Art 36(2)(a)). Three states, then, plus the fourth that is not a
-- state at all: not declared. A product with nothing listed has said nothing
-- (AGENTS.md §8), and the absence of a code from all three arrays is exactly
-- that.
--
-- `allergens` keeps meaning "contains", so every existing reader — labels,
-- the matrix, the dashboard, the incident log — stays correct without being
-- touched. The new states sit beside it.
-- ---------------------------------------------------------------------------

alter table public.products
  add column may_contain text[] not null default '{}',
  add column free_from text[] not null default '{}';
alter table public.recipes add column may_contain text[] not null default '{}';
alter table public.sub_recipes add column may_contain text[] not null default '{}';

comment on column public.products.allergens is 'Contains (1169/2011 Annex II). With may_contain and free_from, one of three declared states; a code in none of them is not declared.';
comment on column public.products.may_contain is 'May contain traces: precautionary, 1169/2011 Art 36(3)(a).';
comment on column public.products.free_from is 'Free from: a claim a person makes after reading a label. Refused while allergens_need_review.';
comment on column public.recipes.may_contain is 'Inherited from the lines'' may_contain, minus anything the dish contains.';
comment on column public.sub_recipes.may_contain is 'Inherited from the lines'' may_contain, minus anything the batch contains.';

-- ── Keeping the three states honest ────────────────────────────────────────

/*
 * Normalised the way `allergens` is (0119), so "milk" and "MILK" are one
 * code. Then the rules between the states:
 *
 * - "Contains" wins over "may contain". A product with milk in it does not
 *   also carry a trace warning for milk; dropping the weaker statement is a
 *   correction, not a loss.
 * - "Contains" and "free from" together is a contradiction, and which of the
 *   two is wrong is not something a trigger can know. Refused.
 * - "Free from" while the list still needs review would be a claim nobody has
 *   checked, the confident failure §8 is about. Refused.
 */
create or replace function public.allergen_states_on_write()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  contains text[] := coalesce(new.allergens, '{}');
  clash text[];
begin
  new.may_contain := coalesce(
    (select array_agg(distinct public.normalise_allergen(a) order by public.normalise_allergen(a))
       from unnest(new.may_contain) a
      where public.normalise_allergen(a) <> all (contains)), '{}');

  if tg_table_name = 'products' then
    new.free_from := coalesce(
      (select array_agg(distinct public.normalise_allergen(a) order by public.normalise_allergen(a))
         from unnest(new.free_from) a), '{}');

    clash := array(select unnest(new.free_from) intersect select unnest(contains)
                   union select unnest(new.free_from) intersect select unnest(new.may_contain));
    if cardinality(clash) > 0 then
      raise exception 'an allergen cannot be both present and free from: %', array_to_string(clash, ', ')
        using errcode = 'check_violation';
    end if;
    if cardinality(new.free_from) > 0 and new.allergens_need_review then
      raise exception 'a free-from claim needs the allergens checked against the label first'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end $$;

/*
 * Named to sort after `*_normalise_allergens` (0119), so `allergens` is
 * already normalised when it is compared against.
 */
create trigger products_zz_allergen_states
  before insert or update of allergens, may_contain, free_from, allergens_need_review on public.products
  for each row execute function public.allergen_states_on_write();
create trigger recipes_zz_allergen_states
  before insert or update of allergens, may_contain on public.recipes
  for each row execute function public.allergen_states_on_write();
create trigger sub_recipes_zz_allergen_states
  before insert or update of allergens, may_contain on public.sub_recipes
  for each row execute function public.allergen_states_on_write();

-- ── Allergens a venue adds ─────────────────────────────────────────────────

/*
 * A guest allergic to something outside the fourteen (kiwi, coriander,
 * garlic) is still allergic. An unrecognised code already passes the
 * normaliser (0119: refusing it would make "leave it out" the safe choice);
 * this gives it a name a screen can show and a list a chef can pick from.
 */
create table public.custom_allergens (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  code text not null check (code ~ '^[A-Z][A-Z0-9_]{1,39}$'),
  name text not null check (btrim(name) <> ''),
  note text,
  created_by_email text,
  created_at timestamptz not null default now(),
  unique (org_id, code)
);

comment on table public.custom_allergens is
  'Allergens a venue declares beyond its regulatory list. Shown by name everywhere a code appears; never replaces a regulatory allergen.';

create or replace function public.custom_allergens_on_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.org_id := coalesce(new.org_id, public.auth_default_org_id());
  new.code := upper(btrim(new.code));
  new.name := btrim(new.name);
  new.created_by_email := coalesce(new.created_by_email, nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''));
  /*
   * "MILK" as a venue's own allergen would let a second definition of milk,
   * with its own name, sit beside the one the law defines. Any spelling that
   * normalises onto a regulatory substance is that substance.
   */
  if exists (select 1 from public.allergen_substances s
              where s.id = new.code or s.id = public.normalise_allergen(new.name)) then
    raise exception '% is already a regulatory allergen', new.name
      using errcode = 'unique_violation';
  end if;
  return new;
end $$;
create trigger custom_allergens_on_write before insert or update on public.custom_allergens
  for each row execute function public.custom_allergens_on_write();

alter table public.custom_allergens enable row level security;
-- Anybody who reads the catalogue reads what its codes mean.
create policy custom_allergens_read on public.custom_allergens for select to authenticated
  using (org_id in (select public.auth_org_ids()));
create policy custom_allergens_insert on public.custom_allergens for insert to authenticated
  with check (public.can_write_section('RECIPES', org_id));
create policy custom_allergens_update on public.custom_allergens for update to authenticated
  using (public.can_write_section('RECIPES', org_id))
  with check (public.can_write_section('RECIPES', org_id));
-- No delete: a code in use on a product would lose its name. Renaming is allowed.
grant select, insert, update on public.custom_allergens to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because)
values ('custom_allergens', null, 'what the catalogue''s allergen codes mean; read with the catalogue')
on conflict (table_name) do nothing;

-- ── "May contain" travels up, worked out by the database ───────────────────

/*
 * A dish may contain what any of its ingredients may contain. Contains
 * travels up through the browser's cascade (0166's apply function) because
 * it moves with the cost and the nutrition; "may contain" moves with
 * nothing else, so it is derived here instead of adding it to that function,
 * which would mean rewriting it whole (AGENTS.md §2). It is never authored on
 * a recipe: any value written is replaced at commit with what the lines say.
 *
 * Deferred to commit, like the versions (0170), so a save of many lines
 * derives once, and from the finished save. A sub-recipe's change fires its
 * own trigger and carries on up; the update is skipped when nothing changed,
 * which is what stops it. The database does not forbid a sub-recipe cycle
 * (0001 leaves that to the app), and it does not need to here: each pass
 * only adds codes, so a cycle reaches a set that no longer changes and stops.
 */
create or replace function public.derive_may_contain(p_type text, p_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct public.normalise_allergen(a) order by public.normalise_allergen(a)), '{}')
    from (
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
    ) x;
$$;

create or replace function public.refresh_may_contain(p_type text, p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  derived text[] := public.derive_may_contain(p_type, p_id);
begin
  if p_type = 'recipes' then
    update public.recipes r set may_contain = derived
     where r.id = p_id
       and r.may_contain is distinct from array(select unnest(derived) except select unnest(r.allergens) order by 1);
  else
    update public.sub_recipes s set may_contain = derived
     where s.id = p_id
       and s.may_contain is distinct from array(select unnest(derived) except select unnest(s.allergens) order by 1);
  end if;
end $$;
revoke all on function public.refresh_may_contain(text, uuid) from public, anon, authenticated;

create or replace function public.may_contain_on_commit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record := case when tg_op = 'DELETE' then old else new end;
  j jsonb := to_jsonb(r);
  parent record;
begin
  case tg_table_name
    when 'recipe_lines' then
      perform public.refresh_may_contain('recipes', (j ->> 'recipe_id')::uuid);
    when 'sub_recipe_lines' then
      perform public.refresh_may_contain('sub_recipes', (j ->> 'sub_recipe_id')::uuid);
    when 'recipes', 'sub_recipes' then
      -- Its own row: a value written by hand, or a contains that moved.
      perform public.refresh_may_contain(tg_table_name, (j ->> 'id')::uuid);
      if tg_table_name = 'sub_recipes' then
        for parent in select distinct recipe_id as id from public.recipe_lines where sub_recipe_id = (j ->> 'id')::uuid loop
          perform public.refresh_may_contain('recipes', parent.id);
        end loop;
        for parent in select distinct sub_recipe_id as id from public.sub_recipe_lines where child_sub_recipe_id = (j ->> 'id')::uuid loop
          perform public.refresh_may_contain('sub_recipes', parent.id);
        end loop;
      end if;
    when 'products' then
      for parent in select distinct recipe_id as id from public.recipe_lines where product_id = (j ->> 'id')::uuid loop
        perform public.refresh_may_contain('recipes', parent.id);
      end loop;
      for parent in select distinct sub_recipe_id as id from public.sub_recipe_lines where product_id = (j ->> 'id')::uuid loop
        perform public.refresh_may_contain('sub_recipes', parent.id);
      end loop;
  end case;
  return null;
end $$;

create constraint trigger products_may_contain after update of may_contain on public.products
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger sub_recipes_may_contain after insert or update of may_contain, allergens on public.sub_recipes
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger recipes_may_contain after insert or update of may_contain, allergens on public.recipes
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger recipe_lines_may_contain after insert or update or delete on public.recipe_lines
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
create constraint trigger sub_recipe_lines_may_contain after insert or update or delete on public.sub_recipe_lines
  deferrable initially deferred for each row execute function public.may_contain_on_commit();
