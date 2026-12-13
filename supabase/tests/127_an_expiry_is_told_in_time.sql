-- ---------------------------------------------------------------------------
-- AST-006: a warranty or contract ending is told to the owner at 90, 30 and
-- 7 days, once each (0192, 0193)
-- ---------------------------------------------------------------------------

begin;
select set_config('hcos.change_reason', 'T-127', true);
delete from notifications where kind in ('WARRANTY_EXPIRING', 'CONTRACT_EXPIRING');
update assets set warranty_until = null;   -- only this file's dates count
update contracts set status = 'TERMINATED';

insert into assets (id, org_id, code, name, warranty_until, status) values
  ('b0000000-0000-4000-8000-000000127001', (select id from organizations where name = 'Demo Kitchen'), 'T-127a', 'T-Blast chiller', current_date + 25, 'IN_SERVICE'),
  ('b0000000-0000-4000-8000-000000127002', (select id from organizations where name = 'Demo Kitchen'), 'T-127b', 'T-Old fryer', current_date + 5, 'DISPOSED'),
  ('b0000000-0000-4000-8000-000000127003', (select id from organizations where name = 'Demo Kitchen'), 'T-127c', 'T-Long way off', current_date + 200, 'IN_SERVICE');
insert into contracts (id, org_id, supplier_id, reference, title, status, starts_on, ends_on, notice_by, auto_renews) values
  ('b0000000-0000-4000-8000-000000127010', (select id from organizations where name = 'Demo Kitchen'),
   (select id from suppliers where org_id = (select id from organizations where name = 'Demo Kitchen') order by name limit 1),
   'T-127-C1', 'T-Refrigeration service', 'ACTIVE', current_date - 300, current_date + 80, current_date + 20, true);

select '── told once, at the threshold it has reached ────────────────────';

select t.expect_value($$select chase_expiries()::text$$,
  'the warranty 25 days out (30-day notice), the contract ending in 80 (90-day) and its notice date in 20 (30-day)', '3');
select t.expect_value($$select chase_expiries()::text$$, 'a second run tells nobody again', '0');
select t.expect_value($$select string_agg(kind::text || '>' || audience_role::text || ' ' || subject, ' | ' order by subject)
                          from notifications where kind in ('WARRANTY_EXPIRING', 'CONTRACT_EXPIRING')$$,
  'to the owner, saying what ends and when',
  'CONTRACT_EXPIRING>OWNER Give notice on T-Refrigeration service within 20 days or it renews | '
  || 'CONTRACT_EXPIRING>OWNER T-Refrigeration service ends in 80 days | '
  || 'WARRANTY_EXPIRING>OWNER Warranty on T-Blast chiller ends in 25 days');

select '── the next threshold, and a changed date, tell again ────────────';

update assets set warranty_until = current_date + 6 where id = 'b0000000-0000-4000-8000-000000127001';
-- Two statements: a count in the same SELECT reads the snapshot taken
-- before the chase wrote anything.
select t.expect_value($$select chase_expiries()::text$$, 'six days out reaches the seven-day threshold', '1');
select t.expect_value($$select count(*)::text from notifications where kind = 'WARRANTY_EXPIRING' and subject like '%in 6 days'$$,
  'and says so', '1');
update assets set warranty_until = current_date + 85 where id = 'b0000000-0000-4000-8000-000000127001';
select t.expect_value($$select chase_expiries()::text$$,
  'a warranty extended to a new date is a new date to be told about', '1');

select '── nothing for what is disposed of, far off, or already past ─────';

select t.expect_value($$select count(*)::text from notifications where subject like '%T-Old fryer%' or subject like '%T-Long way off%'$$,
  'a disposed asset and one 200 days out tell nobody', '0');

select '── the timer''s, not anybody''s ──────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_refused($$select chase_expiries()$$, 'not callable by a member, even the owner', 'permission denied');
reset role;
select t.expect_value($$select notification_section('WARRANTY_EXPIRING') || ' ' || notification_section('CONTRACT_EXPIRING')$$,
  'filed with maintenance and suppliers', 'MAINTENANCE SUPPLIERS');

rollback;
