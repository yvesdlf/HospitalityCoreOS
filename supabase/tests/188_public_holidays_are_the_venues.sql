-- ---------------------------------------------------------------------------
-- PPL-005: the venue's public holidays, kept by People write
-- ---------------------------------------------------------------------------
-- A holiday changes what a leave request is counted at and which hours
-- payroll calls holiday hours (0266), so who may list one is a People
-- question. This pins the guard that was already there, which had no check
-- of its own until the list got a screen.
-- ---------------------------------------------------------------------------
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
set local role authenticated;

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into public_holidays (org_id, name, holiday_on, closed)
    values ((select id from organizations where name = 'Demo Kitchen'), 'T-188 Nyepi', date '2031-03-25', true)$$,
  'somebody with People write lists a holiday', 1);
select t.expect_rows($$update public_holidays set closed = false where name = 'T-188 Nyepi'$$,
  'and can say the venue trades through it', 1);

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused($$insert into public_holidays (org_id, name, holiday_on)
    values ((select id from organizations where name = 'Demo Kitchen'), 'T-188 forged', date '2031-04-01')$$,
  'a member without People write cannot add one', 'PEOPLE');
select t.expect_refused($$update public_holidays set closed = true where name = 'T-188 Nyepi'$$,
  'nor close the venue on one', 'PEOPLE');
select t.expect_refused($$delete from public_holidays where name = 'T-188 Nyepi'$$,
  'nor remove one', 'PEOPLE');

select t.act_as('b0000000-0000-4000-8000-0000001880ff', 'outsider188@test.local');
select t.expect_value($$select count(*)::text from public_holidays where name = 'T-188 Nyepi'$$,
  'another venue does not see this venue''s list', '0');
rollback;
