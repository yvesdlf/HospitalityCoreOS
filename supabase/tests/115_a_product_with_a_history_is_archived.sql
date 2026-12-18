-- ---------------------------------------------------------------------------
-- PRD-001: a product with a history is archived, not deleted (0176)
-- ---------------------------------------------------------------------------
-- chef@ has every section WRITE (fixtures).
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, stock_unit) values
  ('b0000000-0000-4000-8000-000000115001', :'demo', 'T-Flour-115', 'Dry', 'kg', 'ACTIVE', 'g'),
  ('b0000000-0000-4000-8000-000000115002', :'demo', 'T-Typo-115', 'Dry', 'kg', 'ACTIVE', 'g');
insert into stock_movements (org_id, product_id, kind, quantity, unit, unit_cost, reason)
values (:'demo', 'b0000000-0000-4000-8000-000000115001', 'COUNT', 500, 'g', 2, 'T-115 opening count');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a product with a history cannot be deleted ─────────────────────';

-- Before 0176 this deleted the product and its stock movements with it.
select t.expect_refused($$delete from products where id = 'b0000000-0000-4000-8000-000000115001'$$,
  'deleting a product with stock movements is refused', 'Archive it instead');
select t.expect_value($$select count(*)::text from stock_movements where product_id = 'b0000000-0000-4000-8000-000000115001'$$,
  'and its ledger is still there', '1');
select t.expect_rows($$update products set status = 'DISCONTINUED' where id = 'b0000000-0000-4000-8000-000000115001'$$,
  'archiving it is the way, and is allowed', 1);

select '── a product nothing refers to can still go ───────────────────────';

select t.expect_rows($$delete from products where id = 'b0000000-0000-4000-8000-000000115002'$$,
  'a product made by mistake, with no history, is deleted', 1);

select '── every table that would lose a product''s history is checked ────';

-- A table added later that refers to products by cascade or set-null loses
-- history on delete unless it is in the list. Tables that are the product's
-- own attributes (its prices, aliases, barcodes, suppliers, conversions, par
-- rules) go
-- with it, which is right.
select t.expect_value($$
  select coalesce(string_agg(c.conrelid::regclass::text, ', ' order by 1), '')
    from pg_constraint c
   where c.confrelid = 'public.products'::regclass and c.contype = 'f'
     and c.conrelid::regclass::text <> all (public.product_history_tables())
     and c.conrelid::regclass::text not in
       ('product_costs', 'product_aliases', 'product_barcodes', 'product_suppliers', 'product_unit_conversions',
        'product_par_levels', 'asset_spare_parts')
$$, 'no table referring to products is missing from the history list', '');

rollback;
