-- ---------------------------------------------------------------------------
-- MNU-001: sections, and a price or availability per place (0220)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, menu_price) values
  ('b0000000-0000-4000-8000-000000150001', :'demo', 'T150-Oysters', 'Starters', 'ACTUAL', 1, 'portion', 50000);
insert into recipe_costs (recipe_id, total_cost) values ('b0000000-0000-4000-8000-000000150001', 20000);
insert into business_units (id, org_id, code, name) values
  ('b0000000-0000-4000-8000-000000150010', :'demo', 'QRA', 'T150 Restaurant'),
  ('b0000000-0000-4000-8000-000000150011', :'demo', 'QTE', 'T150 Terrace');
insert into menus (id, org_id, business_unit_id, code, name, active_from) values
  ('b0000000-0000-4000-8000-000000150020', :'demo', 'b0000000-0000-4000-8000-000000150010', 'T150-A', 'T150 A', current_date),
  ('b0000000-0000-4000-8000-000000150021', :'demo', 'b0000000-0000-4000-8000-000000150010', 'T150-B', 'T150 B', current_date);
insert into menu_sections (id, org_id, menu_id, name, sort_order) values
  ('b0000000-0000-4000-8000-000000150030', :'demo', 'b0000000-0000-4000-8000-000000150020', 'Starters', 1),
  ('b0000000-0000-4000-8000-000000150031', :'demo', 'b0000000-0000-4000-8000-000000150021', 'Starters', 1);
insert into menu_items (id, org_id, menu_id, recipe_id, selling_price) values
  ('b0000000-0000-4000-8000-000000150040', :'demo', 'b0000000-0000-4000-8000-000000150020',
   'b0000000-0000-4000-8000-000000150001', 60000);

-- Another venue's outlet, to point at.
insert into organizations (id, name, slug)
values ('b0000000-0000-4000-8000-000000150098', 'T150 Other venue', 't150-other');
insert into business_units (id, org_id, code, name)
values ('b0000000-0000-4000-8000-000000150099', 'b0000000-0000-4000-8000-000000150098', 'QXX', 'T150 Elsewhere');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── sections' as "──";
select t.expect_rows($$update menu_items set section_id = 'b0000000-0000-4000-8000-000000150030'
                        where id = 'b0000000-0000-4000-8000-000000150040'$$,
  'a dish goes into a section of its own menu', 1);
select t.expect_refused($$update menu_items set section_id = 'b0000000-0000-4000-8000-000000150031'
                           where id = 'b0000000-0000-4000-8000-000000150040'$$,
  'but not into a section of another menu', 'different menu');
select t.expect_refused($$insert into menu_sections (menu_id, name) values ('b0000000-0000-4000-8000-000000150020', 'Starters')$$,
  'a menu does not have two sections of one name', 'menu_sections_one_name');

select '── places' as "──";
select t.expect_rows($$insert into menu_item_overrides (menu_item_id, business_unit_id, price)
                        values ('b0000000-0000-4000-8000-000000150040', 'b0000000-0000-4000-8000-000000150011', 80000)$$,
  'the terrace charges more for the same dish', 1);
select t.expect_value($$select price::numeric::text || ' ' || priced_by || ' ' || food_cost_percent::text
                         from menu_item_place_pricing where business_unit_id = 'b0000000-0000-4000-8000-000000150011'$$,
  'and the margin there is worked from the terrace price', '80000.00000 place 25.0');
select t.expect_value($$select org_id::text from menu_item_overrides where business_unit_id = 'b0000000-0000-4000-8000-000000150011'$$,
  'the override takes the venue from the dish, not the caller', (select id::text from organizations where name = 'Demo Kitchen'));
select t.expect_rows($$insert into menu_item_overrides (menu_item_id, business_unit_id, is_available)
                        values ('b0000000-0000-4000-8000-000000150040', 'b0000000-0000-4000-8000-000000150010', false)$$,
  'the restaurant can take it off without changing its price', 1);
select t.expect_value($$select price::numeric::text || ' ' || priced_by || ' ' || is_available::text
                         from menu_item_place_pricing where business_unit_id = 'b0000000-0000-4000-8000-000000150010'$$,
  'where the place sets no price, the menu''s price stands and says so', '60000.00000 menu item false');
select t.expect_refused($$insert into menu_item_overrides (menu_item_id, business_unit_id)
                           values ('b0000000-0000-4000-8000-000000150040', 'b0000000-0000-4000-8000-000000150011')$$,
  'an override that changes nothing is refused', 'say_something');
select t.expect_refused($$insert into menu_item_overrides (menu_item_id, business_unit_id, price)
                           values ('b0000000-0000-4000-8000-000000150040', 'b0000000-0000-4000-8000-000000150099', 1)$$,
  'and one naming another venue''s outlet', 'another organisation');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$insert into menu_sections (menu_id, name) values ('b0000000-0000-4000-8000-000000150020', 'Mains')$$,
  'somebody without the menu section cannot add a section', '');
select t.expect_value($$select count(*)::text from menu_item_overrides$$,
  'or read the overrides', '0');

rollback;
