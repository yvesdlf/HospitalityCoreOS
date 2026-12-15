-- ---------------------------------------------------------------------------
-- INT-003: a day of item sales from the till lands in sales_lines (0225)
-- ---------------------------------------------------------------------------
-- Self-contained: the dishes, menu and connection are made here.

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, menu_price) values
  ('b0000000-0000-4000-8000-000000154001', :'demo', 'T154-Burger', 'Mains', 'ACTUAL', 1, 'portion', 90000),
  ('b0000000-0000-4000-8000-000000154002', :'demo', 'T154-Salad', 'Mains', 'ACTUAL', 1, 'portion', 60000);
insert into menus (id, org_id, code, name, active_from) values
  ('b0000000-0000-4000-8000-000000154020', :'demo', 'T154', 'T154 menu', current_date);
insert into menu_items (org_id, menu_id, recipe_id, selling_price, pos_item_code) values
  (:'demo', 'b0000000-0000-4000-8000-000000154020', 'b0000000-0000-4000-8000-000000154001', 90000, '154101'),
  (:'demo', 'b0000000-0000-4000-8000-000000154020', 'b0000000-0000-4000-8000-000000154002', 60000, '154102');
insert into integration_connections (id, org_id, provider, name) values
  ('b0000000-0000-4000-8000-000000154030', :'demo', 'SIMPHONY', 'T154 till');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── a day lands ───────────────────────────────────────────────────';
select t.expect_ok($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-01',
  '[{"miNum": 154101, "slsCnt": 12, "rtnCnt": 2, "slsTtl": 1080000, "dscTtl": -90000, "vatTtl": 98181.818182},
    {"miNum": 154102, "slsCnt": 5, "slsTtl": 300000},
    {"miNum": 999999, "slsCnt": 3, "slsTtl": 45000}]')$$,
  'a day of three till items is written');
select t.expect_value($$select source || ' ' || starts_on || ' ' || ends_on from sales_periods
                        where integration_connection_id = 'b0000000-0000-4000-8000-000000154030'$$,
  'as a one-day period from the till', 'POS 2023-04-01 2023-04-01');
select t.expect_value($$select units_sold::int::text from sales_lines
                        where recipe_id = 'b0000000-0000-4000-8000-000000154001' and business_date = '2023-04-01'$$,
  'the burger is its sales less its returns', '10');
select t.expect_value($$select gross_amount::int || ' ' || discount_amount::int || ' ' || (net_sales is null) from sales_lines
                        where recipe_id = 'b0000000-0000-4000-8000-000000154001' and business_date = '2023-04-01'$$,
  'with the till''s totals as sent, and no net figure invented', '1080000 -90000 true');
select t.expect_value($$select (recipe_id is null)::text || ' ' || units_sold::int from sales_lines
                        where pos_item_code = '999999'$$,
  'an item no dish answers to lands without a dish, not dropped', 'true 3');
select t.expect_value($$select count(*)::text from sales_codes_unmapped where pos_item_code = '999999'$$,
  'and is on the worklist to be mapped', '1');

select '── a corrected day replaces it ───────────────────────────────────';
select t.expect_ok($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-01',
  '[{"miNum": 154101, "slsCnt": 13, "slsTtl": 1170000}]')$$,
  'the till sends the day again, corrected');
select t.expect_value($$select count(*) || ' ' || sum(units_sold)::int from sales_lines sl join sales_periods p on p.id = sl.period_id
                        where p.integration_connection_id = 'b0000000-0000-4000-8000-000000154030'$$,
  'and only the corrected figures are there', '1 13');

select '── what is refused, before anything is written ───────────────────';
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-02',
  '[{"miNum": 154101, "slsCnt": 2, "rtnCnt": 3}]')$$,
  'more returned than sold', 'more returned than sold');
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-02',
  '[{"miNum": 154101, "slsCnt": "lots"}]')$$,
  'a count that is not a number', 'not a number');
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', current_date + 5,
  '[{"miNum": 154101, "slsCnt": 1}]')$$,
  'a day in the future', 'in the future');
select t.expect_value($$select count(*)::text from sales_periods where integration_connection_id = 'b0000000-0000-4000-8000-000000154030'
                        and starts_on = '2023-04-02'$$,
  'and none of those wrote a period', '0');

reset role;
insert into menu_items (org_id, menu_id, recipe_id, selling_price, pos_item_code) values
  (:'demo', 'b0000000-0000-4000-8000-000000154020', 'b0000000-0000-4000-8000-000000154001', 90000, '154103');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-03',
  '[{"miNum": 154101, "slsCnt": 1}, {"miNum": 154103, "slsCnt": 2}]')$$,
  'two till items that are the same dish are refused, not summed', 'till items 154101, 154103');

select '── stock that has moved is not moved again ───────────────────────';
reset role;
update sales_periods set consumption_posted_at = now()
 where integration_connection_id = 'b0000000-0000-4000-8000-000000154030' and starts_on = '2023-04-01';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-01',
  '[{"miNum": 154101, "slsCnt": 20}]')$$,
  'a correction after stock was used against the day is refused', 'stock has already been used');

select '── nobody else ───────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$select public.import_pos_item_sales('b0000000-0000-4000-8000-000000154030', '2023-04-05',
  '[{"miNum": 154101, "slsCnt": 1}]')$$,
  'somebody without ADMIN cannot write till sales', 'only an administrator');

rollback;
