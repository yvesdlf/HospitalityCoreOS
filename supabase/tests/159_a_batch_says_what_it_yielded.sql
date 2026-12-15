-- ---------------------------------------------------------------------------
-- PRO-004: actual against expected yield (0231)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000001590001', :'demo', 'T159-Stock', 'Stocks', 'ACTUAL', 10, 'l');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into production_records (id, org_id, sub_recipe_id, batches, batch_yield_qty, sub_recipe_version, unit, produced_by_email)
values ('b0000000-0000-4000-8000-000001590010', :'demo', 'b0000000-0000-4000-8000-000001590001', 2, 10, 1, 'l', 'chef@test.local'),
       ('b0000000-0000-4000-8000-000001590011', :'demo', 'b0000000-0000-4000-8000-000001590001', 1, 10, 1, 'l', 'chef@test.local');

select '── weighing a batch ───────────────────────────────────────────────';
select t.expect_rows($$insert into production_yields (production_record_id, yield_qty, unit)
                        values ('b0000000-0000-4000-8000-000001590010', 17, 'l')$$,
  'two batches of 10 l came out at 17 l', 1);
select t.expect_value($$select expected_qty::int || ' → ' || actual_qty::int || ' (' || variance_percent || ' %) by ' || measured_by_email
                         from production_yield_variance where production_record_id = 'b0000000-0000-4000-8000-000001590010'$$,
  'expected 20, actual 17, 15 % under, recorded against who weighed it', '20 → 17 (-15.0 %) by chef@test.local');
select t.expect_value($$select coalesce(actual_qty::text, 'not weighed') from production_yield_variance
                         where production_record_id = 'b0000000-0000-4000-8000-000001590011'$$,
  'a batch nobody weighed is "not weighed", not a yield of zero', 'not weighed');

select '── a weighing is a record ────────────────────────────────────────';
select t.expect_refused($$insert into production_yields (production_record_id, yield_qty, unit)
                           values ('b0000000-0000-4000-8000-000001590010', 19, 'l')$$,
  'a batch is weighed once', 'duplicate key');
select t.expect_refused($$update production_yields set yield_qty = 20$$,
  'and the figure cannot be changed afterwards', 'permission denied');
select t.expect_refused($$delete from production_yields$$,
  'nor removed', 'permission denied');
select t.expect_refused($$insert into production_yields (production_record_id, yield_qty, unit)
                           values ('b0000000-0000-4000-8000-000001590011', 9000, 'ml')$$,
  'it is weighed in the batch''s own unit', 'own unit');
select t.expect_rows($$insert into production_yields (production_record_id, yield_qty, unit)
                        values ('b0000000-0000-4000-8000-000001590011', 0, 'l')$$,
  'a batch that burnt yielded nothing, and that can be said', 1);

select '── only for people who make things here ──────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from production_yield_variance where sub_recipe_id = 'b0000000-0000-4000-8000-000001590001'$$,
  'somebody without Production sees no yields', '0');

rollback;
