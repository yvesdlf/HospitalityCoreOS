-- ---------------------------------------------------------------------------
-- An approved count is reopened by the executive chef; a posted one is final
-- (0265)
-- ---------------------------------------------------------------------------
--   chef@   the kitchen's approver here
--   staff@  Inventory write, not an approver
--   owner@  OWNER, approves counts
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'T-186', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;
insert into stocktakes (id, org_id, reference, kind, snapshot_at) values
  ('b0000000-0000-4000-8000-000000186001', :'demo', 'T-186-A', 'FULL', now() - interval '1 hour'),
  ('b0000000-0000-4000-8000-000000186002', :'demo', 'T-186-P', 'FULL', now() - interval '1 hour');
set local session_replication_role = replica;
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'INVENTORY' and business_unit_id is null;
set local session_replication_role = origin;
set local role authenticated;

-- Both counted by the chef and approved by the owner; the second is posted.
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
update stocktakes set status = 'SUBMITTED' where reference like 'T-186-%';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
update stocktakes set status = 'APPROVED' where reference like 'T-186-%';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select post_stocktake('b0000000-0000-4000-8000-000000186002');

select '── a posted count is final ──────────────────────────────────────';
select t.expect_refused($$update stocktakes set status = 'COUNTING' where id = 'b0000000-0000-4000-8000-000000186002'$$,
  'a posted count cannot be set back to counting, to be posted twice', 'final');
select t.expect_refused($$select reopen_stocktake('b0000000-0000-4000-8000-000000186002', 'T-186 wrong')$$,
  'nor reopened, even by the executive chef: its movements are corrected instead', 'correct its stock movements');

select '── an approved count is not set back by hand ─────────────────────';
select t.expect_refused($$update stocktakes set status = 'COUNTING' where id = 'b0000000-0000-4000-8000-000000186001'$$,
  'not even by the executive chef, without saying why', 'reopened by the executive chef');
select t.expect_refused($$update stocktakes set status = 'SUBMITTED' where id = 'b0000000-0000-4000-8000-000000186001'$$,
  'nor back to submitted', 'reopened by the executive chef');

select '── who may reopen it ─────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select reopen_stocktake('b0000000-0000-4000-8000-000000186001', 'T-186 recount')$$,
  'somebody with Inventory write who is not the executive chef cannot', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select reopen_stocktake('b0000000-0000-4000-8000-000000186001', 'T-186 recount')$$,
  'nor the owner, once an executive chef is named', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select reopen_stocktake('b0000000-0000-4000-8000-000000186001', '  ')$$,
  'the executive chef has to say why', 'say why');
select t.expect_ok($$select reopen_stocktake('b0000000-0000-4000-8000-000000186001', 'T-186 the freezer was missed')$$,
  'the executive chef reopens it with a reason');
select t.expect_value($$select status || ':' || coalesce(approved_by_email, '-') || ':' || coalesce(submitted_by_email, '-')
                          from stocktakes where id = 'b0000000-0000-4000-8000-000000186001'$$,
  'it is counting again, with the old sign-off cleared', 'COUNTING:-:-');
select t.expect_value($$select reopened_by_email || ':' || was_approved_by_email || ':' || reason || ':' || (reopened_at > now() - interval '1 minute')
                          from stocktake_reopenings where stocktake_id = 'b0000000-0000-4000-8000-000000186001'$$,
  'and the reopening keeps who, when, why, and who had approved it',
  'chef@test.local:owner@test.local:T-186 the freezer was missed:true');

select '── and it is signed off again by two people ──────────────────────';
select t.expect_rows($$update stocktakes set status = 'SUBMITTED' where id = 'b0000000-0000-4000-8000-000000186001'$$,
  'the chef submits it again', 1);
select t.expect_refused($$update stocktakes set status = 'APPROVED' where id = 'b0000000-0000-4000-8000-000000186001'$$,
  'and still cannot approve their own count', 'cannot approve it');

select '── the ledger is read, not written ───────────────────────────────';
select t.expect_refused($$insert into stocktake_reopenings (org_id, stocktake_id, reason)
    values ((select id from organizations where name = 'Demo Kitchen'), 'b0000000-0000-4000-8000-000000186002', 'T-186 forged')$$,
  'nobody writes a reopening by hand', 'permission denied');
rollback;
