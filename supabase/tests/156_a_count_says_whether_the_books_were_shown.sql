-- ---------------------------------------------------------------------------
-- INV-002: blind or guided, fixed once counting starts (0228)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into stocktakes (id, org_id, reference) values ('b0000000-0000-4000-8000-000000156010', :'demo', 'T-ST-156');

select t.expect_value($$select count_mode from stocktakes where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'a count is blind unless somebody says otherwise', 'BLIND');
select t.expect_rows($$update stocktakes set count_mode = 'GUIDED' where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'before counting starts it can be made guided', 1);
select t.expect_refused($$update stocktakes set count_mode = 'SHOWN' where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'there are only the two kinds', 'count_mode');

select public.open_stocktake('b0000000-0000-4000-8000-000000156010');
select t.expect_value($$select status::text from stocktakes where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'opening it starts the counting', 'COUNTING');
select t.expect_refused($$update stocktakes set count_mode = 'BLIND' where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'and from then on the kind is fixed, so a guided count cannot be passed off as blind', 'fixed once counting starts');
select t.expect_value($$select count_mode from stocktakes where id = 'b0000000-0000-4000-8000-000000156010'$$,
  'it is still recorded as guided', 'GUIDED');

rollback;
