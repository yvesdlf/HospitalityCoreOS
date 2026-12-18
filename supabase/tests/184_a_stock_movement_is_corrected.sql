-- ---------------------------------------------------------------------------
-- A stock movement is corrected by the executive chef (0263)
-- ---------------------------------------------------------------------------
--   chef@   every section WRITE, the kitchen's approver here
--   owner@  OWNER, not the approver once somebody is named
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'T-184', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', null from departments d where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update set approver_email = excluded.approver_email, deputy_email = null;

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
insert into stock_movements (id, product_id, kind, quantity, unit, unit_cost, reason)
select 'b0000000-0000-4000-8000-000000184001', p.id, 'RECEIPT', 12, 'g', 2, 'T-184'
  from products p where p.name = 'T-flour';

select '── a plain edit is refused as before ─────────────────────────────';
select t.expect_refused($$update stock_movements set quantity = 1.2 where id = 'b0000000-0000-4000-8000-000000184001'$$,
  'a movement is not edited directly (no update grant, and the ledger trigger behind it)', 'permission denied');
select t.expect_refused($$insert into stock_movement_changes (org_id, movement_id, old_quantity, new_quantity, reason)
    select org_id, id, 12, 1.2, 'x' from stock_movements where id = 'b0000000-0000-4000-8000-000000184001'$$,
  'nor is a change written into the ledger by hand', 'permission denied');

select '── who corrects it ───────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select correct_stock_movement('b0000000-0000-4000-8000-000000184001', 1.2, null, 'typo')$$,
  'the owner is not the executive chef once one is named', 'executive chef');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select correct_stock_movement('b0000000-0000-4000-8000-000000184001', 1.2, null, '')$$,
  'a correction says why', 'say why');
select t.expect_refused($$select correct_stock_movement('b0000000-0000-4000-8000-000000184001', -12, null, 'flip')$$,
  'a receipt is not turned into a removal', 'direction');
select t.expect_ok($$select correct_stock_movement('b0000000-0000-4000-8000-000000184001', 1.2, 2.5, 'typed 12 for 1.2; invoice price 2.50')$$,
  'the executive chef corrects quantity and cost');

select '── what it keeps ─────────────────────────────────────────────────';
select t.expect_value($$select trim_scale(quantity)::text || ':' || trim_scale(unit_cost)::text || ':' || kind || ':' || actor_email from stock_movements where id = 'b0000000-0000-4000-8000-000000184001'$$,
  'the new figures, the same kind and the same recorder', '1.2:2.5:RECEIPT:chef@test.local');
select t.expect_value($$select trim_scale(old_quantity)::text || '>' || trim_scale(new_quantity)::text || ':' || trim_scale(old_unit_cost)::text || '>' || trim_scale(new_unit_cost)::text || ':' || changed_by_email
    from stock_movement_changes where movement_id = 'b0000000-0000-4000-8000-000000184001'$$,
  'the ledger keeps both figures and who changed them', '12>1.2:2>2.5:chef@test.local');
select t.expect_refused($$update stock_movement_changes set reason = 'x'$$,
  'the change cannot be rewritten', 'permission denied');
select t.expect_refused($$update stock_movements set quantity = 1.2, note = 'sneaked' where id = 'b0000000-0000-4000-8000-000000184001'$$,
  'and the movement is closed to a plain edit again', 'permission denied');
select t.expect_ok($$select correct_stock_movement('b0000000-0000-4000-8000-000000184001', 0, null, 'delivery never arrived')$$,
  'zero is allowed: it did not happen');

select '── the trigger, behind the missing grant ─────────────────────────';
reset role;
select t.expect_refused($$update stock_movements set quantity = 5 where id = 'b0000000-0000-4000-8000-000000184001'$$,
  'even a role with the grant cannot edit a movement without a change on record', 'ledger');
set local role authenticated;

select '── who reads it ──────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from stock_movement_changes$$,
  'somebody without Inventory reads none of it', '0');
rollback;
