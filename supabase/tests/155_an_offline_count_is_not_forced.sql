-- ---------------------------------------------------------------------------
-- PLT-007: a count made offline is neither lost nor forced over another (0227)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit)
values ('b0000000-0000-4000-8000-000000155001', :'demo', 'T-Flour-155', 'Store', 'kg', 'ACTIVE', 'kg', 'kg');
insert into stocktakes (id, org_id, reference, status)
values ('b0000000-0000-4000-8000-000000155010', :'demo', 'T-ST-155', 'OPEN');
insert into stocktake_lines (id, stocktake_id, org_id, product_id, expected_qty, count_unit)
values ('b0000000-0000-4000-8000-000000155020', 'b0000000-0000-4000-8000-000000155010', :'demo',
        'b0000000-0000-4000-8000-000000155001', 10, 'kg');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── a count against the version it saw ────────────────────────────';
select t.expect_value($$select public.record_count('b0000000-0000-4000-8000-000000155020', 8, 1) ->> 'status'$$,
  'is saved', 'SAVED');
select t.expect_value($$select counted_qty::int || ' v' || version || ' ' || counted_by_email from stocktake_lines
                        where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'and the line moves to version 2, counted by the chef', '8 v2 chef@test.local');
select t.expect_value($$select public.record_count('b0000000-0000-4000-8000-000000155020', 8, 1) ->> 'status'$$,
  'sending the same figure again (an answer that got lost) is not a conflict', 'SAVED');
select t.expect_value($$select version::text from stocktake_lines where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'and changes nothing', '2');

select '── a count against a version that has moved on ───────────────────';
select t.expect_value($$select (r ->> 'status') || ' ' || (r ->> 'counted_qty') || ' ' || (r ->> 'counted_by') || ' v' || (r ->> 'version')
                          from (select public.record_count('b0000000-0000-4000-8000-000000155020', 7, 1) as r) x$$,
  'is a conflict, saying what is there and who counted it', 'CONFLICT 8.00000 chef@test.local v2');
select t.expect_value($$select counted_qty::int::text from stocktake_lines where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'and does not overwrite it', '8');
select t.expect_value($$select public.record_count('b0000000-0000-4000-8000-000000155020', 7, 2) ->> 'status'$$,
  '"use mine", against the version the conflict reported, is saved', 'SAVED');
select t.expect_value($$select counted_qty::int || ' v' || version from stocktake_lines where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'as version 3', '7 v3');

select t.expect_refused($$update stocktake_lines set counted_qty = 1 where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'a plain update, which carries no version, is refused', 'record_count');
select t.expect_value($$select version::text from stocktake_variance where stocktake_line_id = 'b0000000-0000-4000-8000-000000155020'$$,
  'the count sheet tells the device which version it is looking at', '3');

select '── clearing is not zero, and is versioned like a count ───────────';
select t.expect_value($$select public.record_count('b0000000-0000-4000-8000-000000155020', null, 3) ->> 'status'$$,
  'a count can be cleared', 'SAVED');
select t.expect_value($$select (counted_qty is null)::text || ' v' || version from stocktake_lines where id = 'b0000000-0000-4000-8000-000000155020'$$,
  'back to not counted, version 4', 'true v4');

select '── the same rules as any other write ─────────────────────────────';
reset role;
update stocktakes set status = 'CANCELLED', cancelled_reason = 'T155' where id = 'b0000000-0000-4000-8000-000000155010';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select public.record_count('b0000000-0000-4000-8000-000000155020', 5, 4)$$,
  'a count that is closed cannot be changed from a device either', 'can no longer change');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$select public.record_count('b0000000-0000-4000-8000-000000155020', 5, 4)$$,
  'and somebody who cannot see the count is told there is no such line', 'no such count line');

rollback;
