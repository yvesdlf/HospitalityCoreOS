-- ---------------------------------------------------------------------------
-- AST-009: spare parts linked to an asset, with their stock (0242)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE
--   staff@  Maintenance READ only, no Inventory
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'MAINTENANCE' and business_unit_id is null;
update member_access set level = 'NONE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004'
   and section_code = 'INVENTORY' and business_unit_id is null;

insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000167099', 'T167 Other Venue', 't167-other');
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000000167010', :'demo', 'T167-Fryer element', 'Spares', 'ea', 'ACTIVE', 'ea', 'ea'),
  ('b0000000-0000-4000-8000-000000167011', :'demo', 'T167-Door seal', 'Spares', 'ea', 'ACTIVE', 'ea', 'ea'),
  ('b0000000-0000-4000-8000-000000167012', 'b0000000-0000-4000-8000-000000167099', 'T167-Their element', 'Spares', 'ea', 'ACTIVE', 'ea', 'ea');
insert into assets (id, org_id, code, name) values ('b0000000-0000-4000-8000-000000167001', :'demo', 'T-167', 'T-167 Fryer');
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, occurred_at) values
  (:'demo', 'b0000000-0000-4000-8000-000000167010', 'RECEIPT', 1, 'ea', 50, now() - interval '1 day');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── linking parts ─────────────────────────────────────────────────';
select t.expect_ok($$insert into asset_spare_parts (asset_id, product_id, min_qty) values
    ('b0000000-0000-4000-8000-000000167001', 'b0000000-0000-4000-8000-000000167010', 3),
    ('b0000000-0000-4000-8000-000000167001', 'b0000000-0000-4000-8000-000000167011', null)$$,
  'an asset''s spare parts are linked, with a minimum or without');
select t.expect_refused($$insert into asset_spare_parts (asset_id, product_id) values
    ('b0000000-0000-4000-8000-000000167001', 'b0000000-0000-4000-8000-000000167012')$$,
  'another venue''s product is not a part of this asset', 'another organisation');
select t.expect_refused($$insert into asset_spare_parts (asset_id, product_id, min_qty) values
    ('b0000000-0000-4000-8000-000000167001', 'b0000000-0000-4000-8000-000000167010', 1)$$,
  'a part is linked once', 'asset_spare_parts_asset_id_product_id_key');

select '── their stock and what to order ────────────────────────────────';
select t.expect_value($$select string_agg(product_name || ':' || coalesce(on_hand::numeric(18,1)::text, '?') || ':' || coalesce(to_order::numeric(18,1)::text, '-'), ' ' order by product_name)
    from asset_spare_part_stock where asset_id = 'b0000000-0000-4000-8000-000000167001'$$,
  'one element on the shelf against three wanted is two to order; no minimum, nothing to order',
  'T167-Door seal:0.0:- T167-Fryer element:1.0:2.0');

select '── for somebody without Inventory ────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(product_name || ':' || coalesce(on_hand::text, 'not shown') || ':' || coalesce(to_order::text, '-'), ' ' order by product_name)
    from asset_spare_part_stock where asset_id = 'b0000000-0000-4000-8000-000000167001'$$,
  'stock is not shown as none, and nothing is called short',
  'T167-Door seal:not shown:- T167-Fryer element:not shown:-');
select t.expect_rows($$delete from asset_spare_parts where asset_id = 'b0000000-0000-4000-8000-000000167001'$$,
  'and they cannot unlink parts', 0);

rollback;
