-- ---------------------------------------------------------------------------
-- IAM-006: invitations go through invite_member and revoke_invitation, carry
-- a reason, are stamped with the real inviter and are logged (0159)
-- ---------------------------------------------------------------------------
-- owner@ is OWNER of Demo Kitchen; chef@, nobody@ and staff@ are CHEF.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');

select '── an invitation needs a reason ─────────────────────────────────';

select t.expect_refused(format($$
  insert into organization_invitations (organization_id, email, role)
  values (%L, 't-direct@test.local', 'CHEF')$$, :'demo'),
  'a direct invitation with no reason is refused, even for the owner', 'needs a reason');
select t.expect_refused($$select invite_member('t-blank@test.local', 'CHEF', '   ')$$,
  'and the function will not take a blank reason', 'needs a reason');

select '── through the function: stamped and logged ────────────────────';

select t.expect_ok($$select invite_member('  T-Sous@Test.Local ', 'CHEF', 'T-new sous chef starts Monday')$$,
  'the owner invites a sous chef, saying why');
select t.expect_value($$
  select concat_ws(' | ', email, role, invited_by, invited_by_email) from organization_invitations
   where email = 't-sous@test.local'$$,
  'the address is normalised and the inviter is the signed-in owner',
  't-sous@test.local | CHEF | a0000000-0000-0000-0000-000000000001 | owner@test.local');
select t.expect_value($$
  select concat_ws(' | ', change, subject_email, after_value, actor_email, reason) from permission_changes
   where change = 'INVITED' and subject_email = 't-sous@test.local'$$,
  'and the log says who was invited, as what, by whom and why',
  'INVITED | t-sous@test.local | CHEF | owner@test.local | T-new sous chef starts Monday');

select '── a withdrawal needs a reason too ──────────────────────────────';

select t.expect_refused($$
  update organization_invitations set revoked_at = now() where email = 't-sous@test.local'$$,
  'a direct withdrawal with no reason is refused', 'needs a reason');
select t.expect_refused($$
  delete from organization_invitations where email = 't-sous@test.local'$$,
  'and so is deleting the invitation', 'needs a reason');
select t.expect_ok($$
  select revoke_invitation((select id from organization_invitations where email = 't-sous@test.local'),
                           'T-candidate took another job')$$,
  'withdrawing it through the function, with a reason');
select t.expect_value($$
  select (revoked_at is not null)::text from organization_invitations where email = 't-sous@test.local'$$,
  'withdraws it', 'true');
select t.expect_value($$
  select concat_ws(' | ', change, subject_email, before_value, reason) from permission_changes
   where change = 'UNINVITED' and subject_email = 't-sous@test.local'$$,
  'and is logged', 'UNINVITED | t-sous@test.local | CHEF | T-candidate took another job');
select t.expect_refused($$
  select revoke_invitation((select id from organization_invitations where email = 't-sous@test.local'),
                           'T-again')$$,
  'an invitation already withdrawn cannot be withdrawn twice', 'not open');

select '── the inviter cannot be forged ─────────────────────────────────';

-- A function call is the only way to set the reason, so set it here the way
-- invite_member does, then try to write somebody else's name on the row.
select t.expect_ok(format($$
  select set_config('hcos.change_reason', 'T-forgery attempt', true);
  insert into organization_invitations (organization_id, email, role, invited_by, invited_by_email)
  values (%L, 't-forged@test.local', 'CHEF', 'a0000000-0000-0000-0000-000000000002', 'chef@test.local');
  select set_config('hcos.change_reason', '', true)$$, :'demo'),
  'an invitation that claims to come from the chef');
select t.expect_value($$
  select invited_by_email from organization_invitations where email = 't-forged@test.local'$$,
  'is stamped with the person who actually sent it', 'owner@test.local');

select '── the existing rules still decide ─────────────────────────────';

-- The suite connects as postgres, which RLS does not apply to.
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_fail($$select invite_member('t-friend@test.local', 'CHEF', 'T-my mate needs a job')$$,
  'a chef cannot invite anybody, reason or not');
select t.expect_value($$select count(*)::text from organization_invitations where email = 't-friend@test.local'$$,
  'and no invitation was made', '0');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'T-runs the office')$$,
  'staff@ is made an admin');
select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'WRITE', null::uuid, 'T-runs the office')$$,
  'with edit rights to Administration');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_fail($$select invite_member('t-boss@test.local', 'OWNER', 'T-a partner is joining')$$,
  'an admin cannot invite an owner');
select t.expect_ok($$select invite_member('t-porter@test.local', 'VIEWER', 'T-night porter')$$,
  'but can invite a viewer');

select '── accepting needs no reason ────────────────────────────────────';

reset role;
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000000b9', 't-porter@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now());
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-0000000000b9', 't-porter@test.local');
select t.expect_ok($$select accept_invitation((select id from organization_invitations where email = 't-porter@test.local'))$$,
  'the porter accepts the invitation without being asked why');
reset role;   -- a viewer may not read the log; read it as the suite
select t.expect_value($$
  select concat_ws(' | ', change, after_value) from permission_changes
   where change = 'JOINED' and subject_user_id = 'a0000000-0000-0000-0000-0000000000b9'$$,
  'and joining is logged', 'JOINED | VIEWER');

rollback;
