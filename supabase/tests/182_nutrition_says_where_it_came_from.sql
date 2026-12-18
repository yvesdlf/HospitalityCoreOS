-- ---------------------------------------------------------------------------
-- NUT-005: a product's nutrition says where it came from (0260)
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'T-182', true);
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select id as p from products where org_id = (select id from organizations where name = 'Demo Kitchen') order by name limit 1 \gset
select set_config('t.p', :'p', false);

select '── imported ──────────────────────────────────────────────────────';
select t.expect_rows($$update products set nutrition_source = 'OTHER', kcal = 1 where id = current_setting('t.p')::uuid$$,
  'a figure sent with a made-up source', 1);
select t.expect_value($$select nutrition_source from products where id = current_setting('t.p')::uuid$$,
  'is recorded as typed by hand', 'MANUAL');
select t.expect_rows($$update products set kcal = 389, fat_g = 6.9, nutrition_source = 'USDA', nutrition_source_ref = '173904'
   where id = current_setting('t.p')::uuid$$, 'figures arrive from USDA with the FDC id', 1);
select t.expect_value($$select nutrition_source || ':' || nutrition_source_ref || ':' || nutrition_sourced_by_email || ':' || (nutrition_sourced_at is not null)
   from products where id = current_setting('t.p')::uuid$$,
  'and say so, stamped with who and when', 'USDA:173904:chef@test.local:true');

select '── edited by hand ────────────────────────────────────────────────';
select t.expect_rows($$update products set name = name || '' where id = current_setting('t.p')::uuid$$,
  'saving the product without touching a figure', 1);
select t.expect_value($$select nutrition_source from products where id = current_setting('t.p')::uuid$$,
  'leaves it USDA', 'USDA');
select t.expect_rows($$update products set nutrition_source = 'MANUAL', nutrition_source_ref = null where id = current_setting('t.p')::uuid$$,
  'relabelling without changing a figure', 1);
select t.expect_value($$select nutrition_source || ':' || nutrition_source_ref from products where id = current_setting('t.p')::uuid$$,
  'changes nothing', 'USDA:173904');
select t.expect_rows($$update products set kcal = 390 where id = current_setting('t.p')::uuid$$,
  'a figure typed by hand, the USDA flag left as it was', 1);
select t.expect_value($$select nutrition_source || ':' || coalesce(nutrition_source_ref, '-') from products where id = current_setting('t.p')::uuid$$,
  'is MANUAL: the USDA claim no longer holds', 'MANUAL:-');
select t.expect_rows($$update products set kcal = 391, nutrition_source = 'USDA' where id = current_setting('t.p')::uuid$$,
  'claiming USDA without an FDC id', 1);
select t.expect_value($$select nutrition_source from products where id = current_setting('t.p')::uuid$$,
  'is MANUAL too', 'MANUAL');
select t.expect_rows($$update products set kcal = 389, nutrition_source = 'USDA', nutrition_source_ref = '173904' where id = current_setting('t.p')::uuid$$,
  'importing the same food again over the hand edit', 1);
select t.expect_value($$select nutrition_source || ':' || nutrition_source_ref from products where id = current_setting('t.p')::uuid$$,
  'is USDA again', 'USDA:173904');

rollback;
