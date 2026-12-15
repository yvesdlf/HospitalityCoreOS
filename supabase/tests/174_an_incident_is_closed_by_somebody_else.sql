-- ---------------------------------------------------------------------------
-- INC-004: an incident is closed by somebody else, by severity (0251)
-- ---------------------------------------------------------------------------
--   staff@  CHEF role, employee T-5, Hygiene write
--   chef@   CHEF role, every section
--   admin@  ADMIN role, Hygiene write
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t1 from employees where employee_number = 'T-1' and org_id = :'demo' \gset
select id as t5 from employees where employee_number = 'T-5' and org_id = :'demo' \gset
select set_config('hcos.change_reason', 'T-174', true);
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now())
on conflict do nothing;
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;
delete from member_access where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-0000000001a1'
   and section_code = 'HYGIENE' and business_unit_id is null;
insert into member_access (org_id, user_id, section_code, level, granted_by_email) values
  (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'HYGIENE', 'WRITE', 'T-174');
update member_access set level = 'WRITE'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'HYGIENE' and business_unit_id is null;

insert into incidents (id, org_id, kind, severity, summary) values
  ('b0000000-0000-4000-8000-000000174001', :'demo', 'GUEST_COMPLAINT', 'MODERATE', 'T-174 Long wait for mains'),
  ('b0000000-0000-4000-8000-000000174002', :'demo', 'PROPERTY', 'SERIOUS', 'T-174 Walk-in door off its hinge');
insert into incidents (id, org_id, kind, severity, summary, owner_employee_id, action_taken) values
  ('b0000000-0000-4000-8000-000000174003', :'demo', 'NEAR_MISS', 'LOW', 'T-174 Wet floor by the pass', :'t5', 'Mat put down');

set local role authenticated;

select '── asking to close ───────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'REQUESTED')$$,
  'not before there is an owner and an action', 'name an owner');
update incidents set owner_employee_id = :'t1', action_taken = 'Apologised; ticket times reviewed with the pass'
 where id in ('b0000000-0000-4000-8000-000000174001', 'b0000000-0000-4000-8000-000000174002');
select t.expect_rows($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'REQUESTED')$$,
  'with both, it is put forward', 1);
select t.expect_value($$select status || ' ' || close_requested_by_email from incidents where id = 'b0000000-0000-4000-8000-000000174001'$$,
  'and waits, recorded against who asked', 'ACTIONED staff@test.local');

select '── nobody closes their own ───────────────────────────────────────';
select t.expect_refused($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'APPROVED')$$,
  'the person who asked cannot approve it', 'cannot decide it');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$update incidents set status = 'CLOSED' where id = 'b0000000-0000-4000-8000-000000174001'$$,
  'nor can anybody close it by editing it', 'closed by approval');

select '── sent back ─────────────────────────────────────────────────────';
select t.expect_refused($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'REJECTED')$$,
  'a rejection says why', 'say why');
select t.expect_rows($$insert into incident_close_decisions (incident_id, decision, note) values ('b0000000-0000-4000-8000-000000174001', 'REJECTED', 'Talk to the guest first')$$,
  'and with a reason it goes back', 1);
select t.expect_value($$select status::text from incidents where id = 'b0000000-0000-4000-8000-000000174001'$$,
  'to investigating', 'INVESTIGATING');

select '── approved ──────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'REQUESTED');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174001', 'APPROVED')$$,
  'a chef may close a moderate incident somebody else put forward', 1);
select t.expect_value($$select status || ' ' || closed_by_email from incidents where id = 'b0000000-0000-4000-8000-000000174001'$$,
  'closed, by the approver', 'CLOSED chef@test.local');
select t.expect_refused($$update incidents set status = 'OPEN' where id = 'b0000000-0000-4000-8000-000000174001'$$,
  'and closed stays closed', 'stays closed');
select t.expect_value($$select string_agg(decision || ' ' || actor_email || ' ' || actor_role, ' | ' order by occurred_at)
    from incident_close_decisions where incident_id = 'b0000000-0000-4000-8000-000000174001'$$,
  'every step is kept, with who and in what role',
  'REQUESTED staff@test.local CHEF | REJECTED chef@test.local CHEF | REQUESTED staff@test.local CHEF | APPROVED chef@test.local CHEF');
select t.expect_refused($$delete from incident_close_decisions where incident_id = 'b0000000-0000-4000-8000-000000174001'$$,
  'and none of them can be removed', 'permission denied');

select '── by severity ───────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174002', 'REQUESTED');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174002', 'APPROVED')$$,
  'a serious incident is beyond a chef', 'needs the ADMIN role');
select t.act_as('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local');
select t.expect_rows($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174002', 'APPROVED')$$,
  'and closed by an administrator', 1);

select '── the owner ─────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174003', 'REQUESTED');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into incident_close_decisions (incident_id, decision) values ('b0000000-0000-4000-8000-000000174003', 'APPROVED')$$,
  'the owner of the follow-up cannot close it either', 'owner of the follow-up');

select '── withdrawn ─────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into incidents (id, org_id, kind, severity, summary) values
  ('b0000000-0000-4000-8000-000000174004', :'demo', 'OTHER', 'LOW', 'T-174 Logged twice');
select t.expect_refused($$update incidents set status = 'WITHDRAWN' where id = 'b0000000-0000-4000-8000-000000174004'$$,
  'withdrawing one says why', 'say why');
select t.expect_rows($$update incidents set status = 'WITHDRAWN', withdrawn_reason = 'Duplicate of the 19:40 entry' where id = 'b0000000-0000-4000-8000-000000174004'$$,
  'and with a reason it is withdrawn', 1);

select '── who sees the decisions ────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_value($$select count(*)::text from incident_close_decisions$$,
  'somebody who cannot see the incidents cannot see how they were closed', '0');

rollback;
