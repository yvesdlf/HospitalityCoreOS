-- ---------------------------------------------------------------------------
-- A dish with a history is archived, not deleted (0177); and neither 0176
-- nor 0177 stands in the way of deleting a whole organisation
-- ---------------------------------------------------------------------------
-- chef@ has every section WRITE (fixtures).
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-116', true);

insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit) values
  ('b0000000-0000-4000-8000-000000116001', :'demo', 'T-Sold-116',   'Mains', 'NEW', 1, 'portion'),
  ('b0000000-0000-4000-8000-000000116002', :'demo', 'T-Moved-116',  'Mains', 'NEW', 1, 'portion'),
  ('b0000000-0000-4000-8000-000000116003', :'demo', 'T-Typo-116',   'Mains', 'NEW', 1, 'portion');
insert into sales_periods (id, org_id, name, starts_on, ends_on, source)
values ('b0000000-0000-4000-8000-000000116030', :'demo', 'T-PERIOD-116', current_date - 1, current_date - 1, 'CSV');
insert into sales_lines (org_id, period_id, recipe_id, units_sold, net_sales, business_date, pos_item_code)
values (:'demo', 'b0000000-0000-4000-8000-000000116030', 'b0000000-0000-4000-8000-000000116001',
        3, 30, current_date - 1, 'T-116');
-- And a product with stock history, so the organisation delete below meets
-- both triggers.
insert into products (id, org_id, name, category, pack_unit, status, stock_unit)
values ('b0000000-0000-4000-8000-000000116010', :'demo', 'T-Salt-116', 'Dry', 'kg', 'ACTIVE', 'g');
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, reason)
values (:'demo', 'b0000000-0000-4000-8000-000000116010', 'COUNT', 100, 'g', 1, 'T-116');
update recipes set status = 'PENDING' where id = 'b0000000-0000-4000-8000-000000116002';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a dish with a history cannot be deleted ────────────────────────';

-- Before 0177 this deleted the dish and its sales lines with it.
select t.expect_refused($$delete from recipes where id = 'b0000000-0000-4000-8000-000000116001'$$,
  'deleting a dish that was sold is refused', 'Archive it instead');
select t.expect_value($$select count(*)::text from sales_lines where recipe_id = 'b0000000-0000-4000-8000-000000116001'$$,
  'and its sales are still there', '1');
select t.expect_refused($$delete from recipes where id = 'b0000000-0000-4000-8000-000000116002'$$,
  'deleting a dish that has moved status is refused', 'status history');
select t.expect_rows($$update recipes set status = 'DISCONTINUED' where id = 'b0000000-0000-4000-8000-000000116001'$$,
  'archiving it is the way, and is allowed', 1);

select '── a dish made by mistake can still go ────────────────────────────';

select t.expect_rows($$delete from recipes where id = 'b0000000-0000-4000-8000-000000116003'$$,
  'a dish with only its creation event is deleted', 1);

select '── every table that would lose a dish''s history is checked ───────';

select t.expect_value($$
  select coalesce(string_agg(c.conrelid::regclass::text, ', ' order by 1), '')
    from pg_constraint c
   where c.confrelid = 'public.recipes'::regclass and c.contype = 'f'
     and c.confdeltype in ('c', 'n', 'd')
     and c.conrelid::regclass::text <> all (public.recipe_history_tables())
     and c.conrelid::regclass::text not in
       ('recipe_lines', 'recipe_costs', 'recipe_line_costs', 'collection_recipes',
        'recipe_status_events')
$$, 'no table that loses a dish''s history on delete is missing from the list', '');

select '── a whole organisation can still be deleted ─────────────────────';

select t.act_as_nobody();
reset role;
select t.expect_rows($$delete from organizations where name = 'Demo Kitchen'$$,
  'deleting an organisation with stock and sales history goes through', 1);

rollback;
