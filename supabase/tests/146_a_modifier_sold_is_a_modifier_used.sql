-- ---------------------------------------------------------------------------
-- INS-003: theoretical consumption includes the modifiers sold (0215)
-- ---------------------------------------------------------------------------
-- Four steaks: three with avocado, two with sauce, all four large.
--   beef     200 g a steak, from the recipe        -> 800 g
--   avocado  60 g a use, a product modifier        -> 180 g
--   wine     50 ml of a sauce that yields 500 ml
--            from 100 ml of wine = 10 ml a use     ->  20 ml
--   "large"  changes the price, moves nothing
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000000146001', :'demo', 'T146-Beef', 'Butchery', 'kg', 'ACTIVE', 'g', 'g'),
  ('b0000000-0000-4000-8000-000000146002', :'demo', 'T146-Avocado', 'Produce', 'kg', 'ACTIVE', 'g', 'g'),
  ('b0000000-0000-4000-8000-000000146003', :'demo', 'T146-Wine', 'Cellar', 'l', 'ACTIVE', 'ml', 'ml');
insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000000146010', :'demo', 'T146-Sauce', 'Base', 'ACTUAL', 500, 'ml');
insert into sub_recipe_lines (org_id, sub_recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values (:'demo', 'b0000000-0000-4000-8000-000000146010', 1, 'b0000000-0000-4000-8000-000000146003', 100, 'ml', 100, 'ml');
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit)
values ('b0000000-0000-4000-8000-000000146020', :'demo', 'T146-Steak', 'Mains', 'ACTUAL', 1, 'portion');
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit, gross_qty, gross_unit)
values (:'demo', 'b0000000-0000-4000-8000-000000146020', 1, 'b0000000-0000-4000-8000-000000146001', 200, 'g', 200, 'g');

insert into menus (id, org_id, name) values ('b0000000-0000-4000-8000-000000146030', :'demo', 'T146 menu');
insert into menu_items (id, org_id, menu_id, recipe_id, selling_price)
values ('b0000000-0000-4000-8000-000000146031', :'demo', 'b0000000-0000-4000-8000-000000146030',
        'b0000000-0000-4000-8000-000000146020', 100000);
insert into menu_item_modifiers (id, org_id, menu_item_id, name, product_id, sub_recipe_id, quantity, quantity_unit, price_delta) values
  ('b0000000-0000-4000-8000-000000146041', :'demo', 'b0000000-0000-4000-8000-000000146031', 'Add avocado',
   'b0000000-0000-4000-8000-000000146002', null, 60, 'g', 15000),
  ('b0000000-0000-4000-8000-000000146042', :'demo', 'b0000000-0000-4000-8000-000000146031', 'Add sauce',
   null, 'b0000000-0000-4000-8000-000000146010', 50, 'ml', 10000),
  ('b0000000-0000-4000-8000-000000146043', :'demo', 'b0000000-0000-4000-8000-000000146031', 'Large',
   null, null, null, null, 20000);

insert into sales_periods (id, org_id, name, starts_on, ends_on, source)
values ('b0000000-0000-4000-8000-000000146050', :'demo', 'T146-PERIOD', current_date - 1, current_date - 1, 'CSV');
insert into sales_lines (id, org_id, period_id, recipe_id, units_sold, net_sales, business_date)
values ('b0000000-0000-4000-8000-000000146051', :'demo', 'b0000000-0000-4000-8000-000000146050',
        'b0000000-0000-4000-8000-000000146020', 4, 400000, current_date - 1);

-- Another venue's modifier, to try to attach.
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000146900', 'T-Other 146', 't-other-146');
insert into menus (id, org_id, name) values ('b0000000-0000-4000-8000-000000146901', 'b0000000-0000-4000-8000-000000146900', 'Theirs');
insert into menu_items (id, org_id, menu_id, selling_price)
values ('b0000000-0000-4000-8000-000000146902', 'b0000000-0000-4000-8000-000000146900', 'b0000000-0000-4000-8000-000000146901', 1);
insert into menu_item_modifiers (id, org_id, menu_item_id, name)
values ('b0000000-0000-4000-8000-000000146903', 'b0000000-0000-4000-8000-000000146900', 'b0000000-0000-4000-8000-000000146902', 'Theirs');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_rows($$insert into sales_line_modifiers (sales_line_id, modifier_id, times_applied) values
  ('b0000000-0000-4000-8000-000000146051', 'b0000000-0000-4000-8000-000000146041', 3),
  ('b0000000-0000-4000-8000-000000146051', 'b0000000-0000-4000-8000-000000146042', 2),
  ('b0000000-0000-4000-8000-000000146051', 'b0000000-0000-4000-8000-000000146043', 4)$$,
  'three avocados, two sauces and four large are recorded against four steaks', 3);

select t.expect_refused($$update sales_line_modifiers set times_applied = 5
                          where modifier_id = 'b0000000-0000-4000-8000-000000146041'$$,
  'a modifier cannot go on more dishes than were sold', 'applied 5 times on a line of 4');
select t.expect_refused($$insert into sales_line_modifiers (sales_line_id, modifier_id, times_applied)
                          values ('b0000000-0000-4000-8000-000000146051', 'b0000000-0000-4000-8000-000000146903', 1)$$,
  'another venue''s modifier is refused', 'another organisation');

select t.expect_value($$select qty::text from sales_usage_theoretical
                         where sales_line_id = 'b0000000-0000-4000-8000-000000146051' and product_name = 'T146-Avocado'$$,
  'the avocado modifier moves three times sixty grams', '180.00000');
select t.expect_value($$select qty::text from sales_usage_theoretical
                         where sales_line_id = 'b0000000-0000-4000-8000-000000146051' and product_name = 'T146-Wine'$$,
  'the sauce modifier moves wine through the preparation, scaled', '20.00000');
select t.expect_value($$select qty::text || ' ' || source from sales_usage_theoretical
                         where sales_line_id = 'b0000000-0000-4000-8000-000000146051' and product_name = 'T146-Beef'$$,
  'the recipe still moves the beef', '800.00000 RECIPE');
select t.expect_value($$select count(*)::text from sales_usage_theoretical
                         where sales_line_id = 'b0000000-0000-4000-8000-000000146051' and source = 'MODIFIER'$$,
  'and "large", which names nothing, moves nothing', '2');

select t.expect_value($$select public.post_sales_consumption('b0000000-0000-4000-8000-000000146050')::text$$,
  'posting the period writes one movement per product', '3');
select t.expect_value($$select string_agg(p.name || ' ' || m.quantity::numeric::text, ', ' order by p.name)
                         from stock_movements m join products p on p.id = m.product_id
                        where p.name like 'T146-%' and m.kind = 'USAGE'$$,
  'including the avocado and the wine', 'T146-Avocado -180.00000, T146-Beef -800.00000, T146-Wine -20.00000');

select t.expect_refused($$delete from sales_line_modifiers where modifier_id = 'b0000000-0000-4000-8000-000000146043'$$,
  'once posted, nothing more is recorded or changed', 'already posted');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from sales_line_modifiers$$,
  'somebody without the menu section reads none of it', '0');

rollback;
