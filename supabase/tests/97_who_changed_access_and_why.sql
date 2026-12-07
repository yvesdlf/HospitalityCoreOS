-- ---------------------------------------------------------------------------
-- IAM-006, IAM-010: membership changes go through server functions and are
-- logged with actor and reason (0158); 0024's rules still hold through them
-- ---------------------------------------------------------------------------
-- owner@ is OWNER of Demo Kitchen; chef@, nobody@ and staff@ are CHEF.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── membership: a change needs a reason ──────────────────────────';

select t.expect_refused($$
  update organization_members set role = 'VIEWER'
   where user_id = 'a0000000-0000-0000-0000-000000000003'
     and organization_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a direct role edit with no reason is refused, even for the owner', 'needs a reason');
select t.expect_refused($$
  delete from organization_members
   where user_id = 'a0000000-0000-0000-0000-000000000003'
     and organization_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'so is a direct removal', 'needs a reason');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000003', 'VIEWER', '  ')$$,
  'and the function will not take a blank reason', 'needs a reason');
select t.expect_refused($$select public.set_section_access('a0000000-0000-0000-0000-000000000003', 'RECIPES', 'READ', null::uuid, '')$$,
  'nor will the access grid', 'needs a reason');
select t.expect_refused($$select public.set_section_access('a0000000-0000-0000-0000-000000000003', 'RECIPES', 'READ', null::uuid)$$,
  'and the old form with no reason is refused too', 'needs a reason');

select '── membership: through the functions, logged ───────────────────';

select t.expect_ok($$select change_member_role('a0000000-0000-0000-0000-000000000003', 'VIEWER', 'T-moved to front of house')$$,
  'the owner changes nobody@ to viewer, saying why');
select t.expect_value($$
  select role::text from organization_members
   where user_id = 'a0000000-0000-0000-0000-000000000003'
     and organization_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'and the role is changed', 'VIEWER');
select t.expect_value($$
  select concat_ws(' | ', change, before_value, after_value, actor_email, reason) from permission_changes
   where subject_user_id = 'a0000000-0000-0000-0000-000000000003' and change = 'ROLE'
     and actor_email = 'owner@test.local'$$,
  'and the log says what, who and why', 'ROLE | CHEF | VIEWER | owner@test.local | T-moved to front of house');

select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000003', 'RECIPES', 'READ', null::uuid, 'T-needs to read the specs')$$,
  'a grant with a reason');
select t.expect_value($$
  select concat_ws(' | ', change, section_code, after_value, reason) from permission_changes
   where subject_user_id = 'a0000000-0000-0000-0000-000000000003' and change = 'GRANT' and section_code = 'RECIPES'
     and reason = 'T-needs to read the specs'$$,
  'is logged as a grant', 'GRANT | RECIPES | READ | T-needs to read the specs');
select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000003', 'RECIPES', 'NONE', null::uuid, 'T-project finished')$$,
  'a revoke with a reason');
select t.expect_value($$
  select concat_ws(' | ', change, section_code, before_value, reason) from permission_changes
   where subject_user_id = 'a0000000-0000-0000-0000-000000000003' and change = 'REVOKE' and section_code = 'RECIPES'
     and reason = 'T-project finished'$$,
  'is logged as a revoke', 'REVOKE | RECIPES | READ | T-project finished');

select t.expect_ok($$select remove_member('a0000000-0000-0000-0000-000000000003', 'T-left the company')$$,
  'removing somebody, saying why');
select t.expect_value($$
  select concat_ws(' | ', change, before_value, reason) from permission_changes
   where subject_user_id = 'a0000000-0000-0000-0000-000000000003' and change = 'REMOVED'
     and actor_email = 'owner@test.local'$$,
  'is logged', 'REMOVED | VIEWER | T-left the company');

select '── membership: 0024''s rules still hold through the functions ────';

select t.expect_ok($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'T-runs the office')$$,
  'staff@ is made an administrator');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000002', 'OWNER', 'T-because')$$,
  'an administrator cannot make anyone an owner', 'only an owner can make someone an owner');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000001', 'CHEF', 'T-because')$$,
  'nor change an owner', 'only an owner can change or remove another owner');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'OWNER', 'T-because')$$,
  'nor promote themselves', 'own role|only an owner');
select t.expect_refused($$select remove_member('a0000000-0000-0000-0000-000000000004', 'T-because')$$,
  'nor remove themselves', 'own membership');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'CHEF', 'T-because')$$,
  'a chef cannot change anybody''s role', 'only owners and administrators|not a member here');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select change_member_role('a0000000-0000-0000-0000-000000000001', 'ADMIN', 'T-stepping back')$$,
  'the last owner cannot step down', 'own role|last owner');

select '── membership: the log is read by those who manage it, and kept ─';

-- Policies only bite under the authenticated role; the suite connects as postgres.
set local role authenticated;
select t.expect_fail($$update permission_changes set reason = 'T-rewritten' where true$$,
  'nobody can edit the log, not even the owner');
select t.expect_fail($$delete from permission_changes where true$$,
  'nor delete from it');
reset role;
select t.expect_refused($$update permission_changes set reason = 'T-rewritten' where reason = 'T-left the company'$$,
  'and even a superuser edit is refused by the trigger', 'append-only');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from permission_changes$$,
  'a chef reads none of it', '0');
reset role;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
set local role authenticated;
select t.expect_value($$select (count(*) > 0)::text from permission_changes$$,
  'an administrator reads it', 'true');
reset role;

rollback;
