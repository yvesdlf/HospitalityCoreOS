-- ---------------------------------------------------------------------------
-- PRD-004: a product's status moves by rule, and discontinuing one says so
-- ---------------------------------------------------------------------------
-- Three rules, each enforced here rather than by which options a dropdown
-- offers:
--
--  1. Status moves only along the paths below. PENDING is "not yet checked":
--     the workbook import creates every product that way, with its allergens
--     unread. Nothing goes back to PENDING, because "checked" is not
--     something a person can un-know, and a product cannot skip from
--     DISCONTINUED to INACTIVE as if it had merely been paused.
--
--  2. A dish or preparation cannot go live while it uses a PENDING product.
--     The spec says "only Actual products in active recipes"; only PENDING
--     is refused, deliberately. A live dish whose product is later
--     discontinued must keep costing and keep being served until the kitchen
--     replaces it (ingredient-autocomplete.tsx says the same of the editor),
--     so refusing DISCONTINUED here would make every live dish built on it
--     unsavable the moment a supplier stops a line.
--
--  3. Discontinuing a product notifies the kitchen, naming how many dishes
--     and preparations use it and the first few. The notice goes to the
--     CHEF role, as the price-move alert does (0094): recipes carry no owner
--     column, and inventing one here would be a data-model change.
--
-- The status history the spec calls product_status_log already exists:
-- products.status is an audited field (record_field_changes, 0126), so every
-- change is in field_changes with who, when, from and to. A second ledger of
-- the same facts would be two records that can disagree.
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'PRODUCT_DISCONTINUED';

create or replace function public.product_status_path()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = old.status then
    return new;
  end if;
  if (old.status, new.status) not in (
      ('PENDING'::public.product_status, 'ACTIVE'::public.product_status),
      ('PENDING', 'DISCONTINUED'),
      ('ACTIVE', 'INACTIVE'), ('ACTIVE', 'DISCONTINUED'),
      ('INACTIVE', 'ACTIVE'), ('INACTIVE', 'DISCONTINUED'),
      ('DISCONTINUED', 'ACTIVE')) then
    raise exception 'a product cannot go from % to %', old.status, new.status
      using errcode = 'check_violation',
            hint = case when new.status = 'PENDING'
                        then 'PENDING means not yet checked; a checked product does not become unchecked.'
                        else 'Allowed: PENDING > ACTIVE, ACTIVE <> INACTIVE, any > DISCONTINUED, DISCONTINUED > ACTIVE.' end;
  end if;
  return new;
end $$;

drop trigger if exists products_status_path on public.products;
create trigger products_status_path before update of status on public.products
  for each row execute function public.product_status_path();

/*
 * Who is told, and about what. Counts dishes and preparations that still
 * matter: a DISCONTINUED dish is already off the menu and needs no warning.
 * Direct use only; a dish that reaches the product through a preparation is
 * the preparation's to fix, and the notice names the preparation.
 */
create or replace function public.product_discontinued_notice()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  users   text[];
  n       integer;
begin
  if new.status <> 'DISCONTINUED' or old.status = 'DISCONTINUED' then
    return new;
  end if;

  select array_agg(name order by name), count(*) into users, n from (
    select r.name from public.recipes r
     where r.status <> 'DISCONTINUED'
       and exists (select 1 from public.recipe_lines l where l.recipe_id = r.id and l.product_id = new.id)
    union
    select s.name from public.sub_recipes s
     where s.status <> 'DISCONTINUED'
       and exists (select 1 from public.sub_recipe_lines l where l.sub_recipe_id = s.id and l.product_id = new.id)
  ) used;

  if n = 0 then
    return new;              -- Nobody uses it; nothing to replace.
  end if;

  perform public.notify(
    new.org_id,
    'PRODUCT_DISCONTINUED'::public.notification_kind,
    new.name || ' is discontinued — used in ' || n
      || case when n = 1 then ' dish or preparation' else ' dishes and preparations' end,
    'Still using it: ' || array_to_string(users[1:5], ', ')
      || case when n > 5 then ' and ' || (n - 5) || ' more' else '' end
      || '. They keep costing at its last price until it is replaced.',
    'CHEF'::public.org_role,
    null,
    'products',
    new.id);
  return new;
end $$;

drop trigger if exists products_discontinued_notice on public.products;
create trigger products_discontinued_notice after update of status on public.products
  for each row execute function public.product_discontinued_notice();

/*
 * Rule 2, on the way in to ACTUAL. Its own trigger rather than a line added
 * to recipe_status_workflow(): that function is the approval rule (0160), and
 * rewriting it in full to add one check is how a migration here once dropped
 * another's line (AGENTS.md §2).
 */
create or replace function public.live_needs_checked_products()
returns trigger language plpgsql set search_path = '' as $$
declare
  unchecked text;
begin
  if new.status <> 'ACTUAL' or old.status = 'ACTUAL' then
    return new;
  end if;
  if tg_table_name = 'recipes' then
    select string_agg(p.name, ', ' order by p.name) into unchecked
      from public.recipe_lines l join public.products p on p.id = l.product_id
     where l.recipe_id = new.id and p.status = 'PENDING';
  else
    select string_agg(p.name, ', ' order by p.name) into unchecked
      from public.sub_recipe_lines l join public.products p on p.id = l.product_id
     where l.sub_recipe_id = new.id and p.status = 'PENDING';
  end if;
  if unchecked is not null then
    raise exception '% cannot go live while it uses products not yet checked: %', new.name, unchecked
      using errcode = 'check_violation',
            hint = 'Check each product (its price, pack and allergens) and set it ACTIVE first.';
  end if;
  return new;
end $$;

drop trigger if exists recipes_live_needs_checked_products on public.recipes;
create trigger recipes_live_needs_checked_products before update of status on public.recipes
  for each row execute function public.live_needs_checked_products();
drop trigger if exists sub_recipes_live_needs_checked_products on public.sub_recipes;
create trigger sub_recipes_live_needs_checked_products before update of status on public.sub_recipes
  for each row execute function public.live_needs_checked_products();

/*
 * And on lines written into something already live: otherwise the rule is
 * walked round by approving a dish first and adding the unchecked product
 * afterwards.
 */
create or replace function public.live_line_needs_checked_product()
returns trigger language plpgsql set search_path = '' as $$
declare
  parent_live boolean;
  pending     text;
begin
  if new.product_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.product_id is not distinct from old.product_id then
    return new;              -- An existing line's quantity changing is not a new product arriving.
  end if;
  select name into pending from public.products where id = new.product_id and status = 'PENDING';
  if pending is null then
    return new;
  end if;
  if tg_table_name = 'recipe_lines' then
    select status = 'ACTUAL' into parent_live from public.recipes where id = new.recipe_id;
  else
    select status = 'ACTUAL' into parent_live from public.sub_recipes where id = new.sub_recipe_id;
  end if;
  if coalesce(parent_live, false) then
    raise exception 'a live dish or preparation cannot take % until it is checked', pending
      using errcode = 'check_violation',
            hint = 'Set the product ACTIVE first, or take the dish off the menu to change it.';
  end if;
  return new;
end $$;

drop trigger if exists recipe_lines_live_needs_checked_product on public.recipe_lines;
create trigger recipe_lines_live_needs_checked_product before insert or update of product_id on public.recipe_lines
  for each row execute function public.live_line_needs_checked_product();
drop trigger if exists sub_recipe_lines_live_needs_checked_product on public.sub_recipe_lines;
create trigger sub_recipe_lines_live_needs_checked_product before insert or update of product_id on public.sub_recipe_lines
  for each row execute function public.live_line_needs_checked_product();
