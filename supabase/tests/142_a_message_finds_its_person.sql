-- ---------------------------------------------------------------------------
-- NOT-001: a notification for a user, a role, an employee, or the duty
-- manager on shift now (0211)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

select t.act_as_nobody();
-- A shared channel, so the personal-message rule has something to skip.
insert into message_channels (org_id, kind, name, enabled, config)
values (:'demo', 'EMAIL', 'Email', true, '{"default_recipient": "managers@demo.test"}')
on conflict (org_id, kind) do update set enabled = true, kinds = '{}', config = excluded.config;

select '── to one person ────────────────────────────────────────────────' as "──";

select t.expect_value($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_DECIDED',
    'T142 your leave was approved', null, p_user => 'a0000000-0000-0000-0000-000000000002')::text$$,
  'a message to one member is one notification', '1');

select t.expect_value($$select coalesce(string_agg(d.status || ':' || coalesce(d.destination, '-'), ' '), 'none')
                         from message_deliveries d join notifications n on n.id = d.notification_id
                        where n.subject = 'T142 your leave was approved'$$,
  'and it is not sent to the venue''s shared channel', 'SKIPPED:-');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select count(*)::text from notifications where subject = 'T142 your leave was approved'$$,
  'the owner, who reads every section, does not see somebody else''s message', '0');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value($$select count(*)::text from notifications where subject = 'T142 your leave was approved'$$,
  'the person it is for does', '1');
select t.expect_refused($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_DECIDED', 'T142 from a browser', null,
    p_user => 'a0000000-0000-0000-0000-000000000001')$$,
  'a browser cannot raise one itself', 'permission denied');
reset role;

select '── exactly one recipient ────────────────────────────────────────' as "──";

select t.expect_refused($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_DECIDED', 'T142 nobody', null)$$,
  'no recipient is refused, not sent to nobody', 'exactly one recipient');
select t.expect_refused($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_DECIDED', 'T142 two', null,
    p_user => 'a0000000-0000-0000-0000-000000000002', p_role => 'CHEF')$$,
  'two recipients at once are refused', 'exactly one recipient');
select t.expect_refused($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_DECIDED', 'T142 stranger', null,
    p_user => '00000000-0000-4000-8000-0000000014ff')$$,
  'somebody who is not a member is refused', 'not a member');

select t.expect_value($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'LEAVE_REQUESTED', 'T142 for the chefs', null,
    p_role => 'CHEF')::text$$,
  'a role is still a recipient', '1');
select t.expect_value($$select audience_role::text from notifications where subject = 'T142 for the chefs'$$,
  'addressed to the role', 'CHEF');

select '── the duty manager ─────────────────────────────────────────────' as "──";

select t.expect_value($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'HACCP_CRITICAL', 'T142 walk-in at 9 C', null,
    p_duty_manager => true)::text$$,
  'with nobody on duty, one notification is raised', '1');
select t.expect_value($$select coalesce(audience_role::text, 'a person') from notifications where subject = 'T142 walk-in at 9 C'$$,
  'and it goes to every manager rather than nobody', 'ADMIN');

insert into job_roles (id, org_id, title, is_duty_manager)
values ('b0000000-0000-4000-8000-000001420001', :'demo', 'T142 Duty manager', true);
insert into employees (id, org_id, employee_number, first_name, last_name, user_id)
values ('b0000000-0000-4000-8000-000001420002', :'demo', 'T142-1', 'Dee', 'Uty', 'a0000000-0000-0000-0000-000000000002');
insert into shifts (org_id, employee_id, job_role_id, starts_at, ends_at, status)
values (:'demo', 'b0000000-0000-4000-8000-000001420002', 'b0000000-0000-4000-8000-000001420001',
        now() - interval '2 hours', now() + interval '6 hours', 'PUBLISHED'),
       -- Rostered tonight, not now: not on duty yet.
       (:'demo', 'b0000000-0000-4000-8000-000001420002', 'b0000000-0000-4000-8000-000001420001',
        now() + interval '10 hours', now() + interval '18 hours', 'PUBLISHED');

select t.expect_value($$select public.notify_recipients(
    (select id from organizations where name = 'Demo Kitchen'), 'HACCP_CRITICAL', 'T142 freezer at -5 C', null,
    p_duty_manager => true)::text$$,
  'with a duty manager on shift now, one notification is raised', '1');
select t.expect_value($$select string_agg(coalesce(audience_user_id::text, audience_role::text), ',') from notifications where subject = 'T142 freezer at -5 C'$$,
  'and it names the person on shift, not the whole role', 'a0000000-0000-0000-0000-000000000002');

select public.tell_haccp_breach((select id from organizations where name = 'Demo Kitchen'), 'CRITICAL',
  'T142 cooling log', 'stage 2 missed', null, null, null);
select t.expect_value($$select coalesce(audience_user_id::text, audience_role::text) from notifications
                         where subject like 'Critical breach: T142 cooling log%'$$,
  'a critical HACCP breach goes to the duty manager on shift, by name (0189 routed it to every ADMIN)',
  'a0000000-0000-0000-0000-000000000002');

update shifts set status = 'DRAFT' where employee_id = 'b0000000-0000-4000-8000-000001420002';
select t.expect_value($$select count(*)::text from public.duty_managers_on((select id from organizations where name = 'Demo Kitchen'))$$,
  'a draft rota puts nobody on duty', '0');

rollback;
