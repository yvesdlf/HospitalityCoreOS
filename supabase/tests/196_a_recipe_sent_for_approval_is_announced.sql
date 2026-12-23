-- ---------------------------------------------------------------------------
-- A dish sent for approval tells the approver; the answer tells its author (0277)
-- ---------------------------------------------------------------------------
--   staff@  given Recipes WRITE: writes and sends the dish
--   owner@  OWNER: approves while the venue names nobody
--   chef@   named the kitchen's approver half way through
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
delete from department_approvers a using departments d
 where d.id = a.department_id and d.code = 'KITCHEN' and a.org_id = :'demo';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select set_section_access('a0000000-0000-0000-0000-000000000004', 'RECIPES', 'WRITE', null::uuid, 'T196 the cook writes recipes');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into recipes (id, org_id, name, status, menu_price, method) values
  ('c0000000-0000-4000-8000-000000196001', :'demo', 'T196 Rendang', 'NEW', 12, '{"Braise."}'),
  ('c0000000-0000-4000-8000-000000196002', :'demo', 'T196 Sambal', 'NEW', 4, '{"Pound."}');
insert into products (id, org_id, name, category, pack_unit, status, gross_unit, stock_unit) values
  ('b0000000-0000-4000-8000-000001960010', :'demo', 'T196-Chilli', 'Produce', 'kg', 'ACTIVE', 'kg', 'kg');
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
values (:'demo', 'c0000000-0000-4000-8000-000000196002', 1, 'b0000000-0000-4000-8000-000001960010', 0.1, 'kg');

reset role;
create temp view t196 as
  select kind::text, audience_user_id, subject, body from notifications where entity_id::text like 'c0000000-0000-4000-8000-000000196%';
set local role authenticated;

select '── nobody named: the owners and admins hear ─────────────────────';
-- Only the suite's own people are compared. CI loads the demo seed, whose
-- Demo Kitchen has a second owner (demo@), and that owner rightly hears too.
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(email || ':' || named, ' ' order by email) from approval_contacts((select id from organizations where name = 'Demo Kitchen'))
   where email like '%@test.local'$$,
  'the screen can say who approves, and that nobody is named', 'owner@test.local:false');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000196001', 'PENDING', 'New braise for the set menu')$$,
  'the cook sends the dish for approval');
reset role;
select t.expect_value($$select string_agg(u.email || ' | ' || subject || ' | ' || body, '; ') from t196 join auth.users u on u.id = audience_user_id where kind = 'RECIPE_SUBMITTED' and u.email like '%@test.local'$$,
  'the owner is told it is waiting, by whom, with the note',
  'owner@test.local | T196 Rendang is waiting for your approval | staff@test.local sent T196 Rendang for approval. Note: New braise for the set menu');

select '── the owner sends it back; the cook hears why ───────────────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000196001', 'NEW', 'Cost it with the new beef price')$$,
  'the owner sends it back');
reset role;
select t.expect_value($$select string_agg(u.email || ' | ' || subject || ' | ' || body, '; ') from t196 join auth.users u on u.id = audience_user_id where kind = 'RECIPE_DECIDED'$$,
  'the cook is told, with the reason',
  'staff@test.local | T196 Rendang was sent back | owner@test.local sent back T196 Rendang. Note: Cost it with the new beef price');

select '── once an approver is named, only they hear ────────────────────';
insert into department_approvers (org_id, department_id, approver_email, business_unit_id)
select :'demo', d.id, 'chef@test.local', d.id
  from departments d where d.code = 'KITCHEN' and d.org_id = :'demo';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select string_agg(email || ':' || named, ' ' order by email) from approval_contacts((select id from organizations where name = 'Demo Kitchen'))
   where email like '%@test.local'$$,
  'the screen names the executive chef', 'chef@test.local:true');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000196002', 'PENDING', null)$$, 'the cook sends another');
reset role;
select t.expect_value($$select string_agg(u.email, ' ') from t196 join auth.users u on u.id = audience_user_id
    where kind = 'RECIPE_SUBMITTED' and subject like 'T196 Sambal%'$$,
  'the named approver is told, and the owner is not', 'chef@test.local');

select '── approved; and nobody is told what they did themselves ────────';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000196002', 'ACTUAL', 'Good to go')$$, 'the executive chef approves it');
reset role;
select t.expect_value($$select subject from t196 where kind = 'RECIPE_DECIDED' and subject like 'T196 Sambal%'$$,
  'the cook hears it was approved', 'T196 Sambal was approved');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into recipes (id, org_id, name, status) values ('c0000000-0000-4000-8000-000000196003', :'demo', 'T196 Own', 'NEW');
select t.fixture($$select set_recipe_status('c0000000-0000-4000-8000-000000196003', 'PENDING', null)$$);
reset role;
select t.expect_value($$select count(*)::text from t196 where subject like 'T196 Own%'$$,
  'the approver sending their own dish is not told it is waiting for them', '0');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from notifications where kind = 'RECIPE_SUBMITTED' and entity_id::text like 'c0000000-0000-4000-8000-000000196%'$$,
  'and the cook cannot read the approvers'' notices', '0');

rollback;
