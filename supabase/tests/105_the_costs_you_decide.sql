-- ---------------------------------------------------------------------------
-- IAM-003: a superior sees the people whose costing they decide, and nobody
-- else (0167)
-- ---------------------------------------------------------------------------
--   chef@    has an employee record; staff@ reports to it
--   staff@   reports to chef@
--   nobody@  nobody reports to them
--   owner@   OWNER
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-costs list', true);

insert into employees (id, org_id, user_id, employee_number, first_name, last_name,
                       work_email, employment_status)
values ('b0000000-0000-4000-8000-0000001050c1', :'demo',
        'a0000000-0000-0000-0000-000000000002', 'T-CHEF-105', 'Head', 'Chef',
        'chef@test.local', 'ACTIVE');
update employees set manager_id = 'b0000000-0000-4000-8000-0000001050c1'
 where org_id = :'demo' and employee_number = 'T-5';

select '── costs list: whose costing you decide ─────────────────────────';

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$
  select string_agg(user_id::text || ' ' || level::text, ', ') from costs_grants_i_decide()$$,
  'the chef sees the one person who reports to them, holding nothing yet',
  'a0000000-0000-0000-0000-000000000004 NONE');

select t.expect_ok($$
  select set_section_access('a0000000-0000-0000-0000-000000000004', 'COSTS', 'READ',
                            null::uuid, 'T-sous may read costs')$$,
  'grants them reading from that list');
select t.expect_value($$
  select level::text from costs_grants_i_decide()
   where user_id = 'a0000000-0000-0000-0000-000000000004'$$,
  'and the list says what they hold now', 'READ');

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$ select count(*)::text from costs_grants_i_decide() $$,
  'somebody nobody reports to decides nobody''s costing', '0');

select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$
  select count(*)::text from costs_grants_i_decide()
   where user_id = 'a0000000-0000-0000-0000-000000000004'$$,
  'nor does anybody appear on their own list', '0');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$
  select (count(*) >= 2)::text from costs_grants_i_decide()
   where user_id in ('a0000000-0000-0000-0000-000000000002',
                     'a0000000-0000-0000-0000-000000000004')$$,
  'an owner sees every member with an employee record', 'true');

reset role;
rollback;
