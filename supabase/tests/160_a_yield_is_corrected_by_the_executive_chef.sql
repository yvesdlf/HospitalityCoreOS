-- ---------------------------------------------------------------------------
-- A weighed yield changes only with the executive chef, and every change is
-- dated (0233; yves, 2026-12-15)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

-- admin@: an ADMIN of the venue, for the fall-back when no executive chef is named.
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;

insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit)
values ('b0000000-0000-4000-8000-000001600001', :'demo', 'T160-Stock', 'Stocks', 'ACTUAL', 10, 'l');

-- chef@ is the executive chef here: the kitchen's named approver.
update department_approvers a set approver_email = 'chef@test.local', deputy_email = 'deputy@nowhere.test'
  from departments d where d.id = a.department_id and d.code = 'KITCHEN' and a.org_id = :'demo';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into production_records (id, org_id, sub_recipe_id, batches, batch_yield_qty, sub_recipe_version, unit, produced_by_email)
values ('b0000000-0000-4000-8000-000001600010', :'demo', 'b0000000-0000-4000-8000-000001600001', 1, 10, 1, 'l', 'chef@test.local');
insert into production_yields (production_record_id, yield_qty, unit) values ('b0000000-0000-4000-8000-000001600010', 8, 'l');
-- A cook who makes things, and reports to chef@.
select set_section_access('a0000000-0000-0000-0000-000000000004', 'PRODUCTION', 'WRITE', null::uuid, 'T160 the cook makes things');

select '── a cook cannot change a weighed yield ──────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select correct_batch_yield('b0000000-0000-4000-8000-000001600010', 9.5, 'misread the jug')$$,
  'a cook with Production write is still not the executive chef', 'only the executive chef');
select t.expect_refused($$update production_yields set yield_qty = 9.5$$,
  'and has no way round the function', 'permission denied');

select '── the executive chef can, and it is recorded ────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select correct_batch_yield('b0000000-0000-4000-8000-000001600010', 9.5, '  ')$$,
  'a change says why', 'say why');
select t.expect_ok($$select correct_batch_yield('b0000000-0000-4000-8000-000001600010', 9.5, 'misread the jug')$$,
  'the executive chef corrects 8 l to 9.5 l');
select t.expect_value($$select actual_qty::numeric(6,1) || ' / ' || changes || ' / ' || measured_by_email
                         from production_yield_variance where production_record_id = 'b0000000-0000-4000-8000-000001600010'$$,
  'the figure is the corrected one, the change is counted, the first weigher is kept', '9.5 / 1 / chef@test.local');
select t.expect_value($$select old_qty::numeric(6,1) || ' → ' || new_qty::numeric(6,1) || ', ' || reason || ', by ' || changed_by_email
                            || case when changed_at is not null then ', dated' else '' end
                         from production_yield_changes c join production_yields y on y.id = c.yield_id
                        where y.production_record_id = 'b0000000-0000-4000-8000-000001600010'$$,
  'the history has the old figure, the new one, why, who and when', '8.0 → 9.5, misread the jug, by chef@test.local, dated');
select t.expect_refused($$delete from production_yield_changes where reason = 'misread the jug'$$,
  'and the history cannot be removed', 'permission denied');
select t.expect_refused($$update production_yield_changes set reason = 'x' where reason = 'misread the jug'$$,
  'or rewritten', 'permission denied');

select '── a venue that has named no executive chef falls back to admin ──';
reset role;
delete from department_approvers a using departments d where d.id = a.department_id and d.code = 'KITCHEN' and a.org_id = :'demo';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select correct_batch_yield('b0000000-0000-4000-8000-000001600010', 9, 'second look')$$,
  'then a CHEF member cannot', 'only the executive chef');
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_value($$select kitchen_approver_ok((select id from organizations where name = 'Demo Kitchen'))::text$$,
  'and an ADMIN can', 'true');
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
reset role;
select t.expect_value($$select kitchen_approver_ok('00000000-0000-0000-0000-00000000dead')::text$$,
  'somebody who is not a member of the venue is a plain no, not a null', 'false');

rollback;
