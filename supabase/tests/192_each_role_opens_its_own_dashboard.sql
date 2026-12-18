-- ---------------------------------------------------------------------------
-- INS-004: role dashboards and the counts behind them (0271)
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'T-192', true);
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t1 from employees where org_id = :'demo' and employee_number = 'T-1' \gset
delete from leave_requests where org_id = :'demo';
delete from employee_certifications where org_id = :'demo';
insert into employee_certifications (org_id, employee_id, kind, expires_on) values
  (:'demo', :'t1', 'T192-NEAR', current_date + 10), (:'demo', :'t1', 'T192-FAR', current_date + 100);
insert into leave_requests (org_id, employee_id, leave_type_id, starts_on, ends_on, days, status)
select :'demo', :'t1', (select id from leave_types where org_id = :'demo' limit 1), current_date + 60, current_date + 61, 2, 'REQUESTED';
-- staff@ is given Hygiene read only.
set local session_replication_role = replica;
update member_access set level = 'READ'
 where org_id = :'demo' and user_id = 'a0000000-0000-0000-0000-000000000004' and section_code = 'HYGIENE' and business_unit_id is null;
set local session_replication_role = origin;

select '── role defaults ─────────────────────────────────────────────────';
select t.expect_value(format($$select string_agg(role::text || ':' || items[1], ' ' order by role) from screen_layouts
                               where org_id = %L and surface = 'DASHBOARD' and user_id is null$$, :'demo'),
  'each of owner, GM and head chef has a default dashboard, starting with their own question', 'OWNER:money ADMIN:venue CHEF:kitchen');
update screen_layouts set items = array['units'] where org_id = :'demo' and role = 'CHEF' and user_id is null;
-- Without the "not exists", the unique index would refuse the reseed and
-- take seed_organization_defaults down with it; expect_ok keeps that a FAIL
-- rather than an aborted transaction that silently skips the rest.
select t.expect_ok(format('select public.seed_role_dashboards(%L)', :'demo'), 'seeding a venue that already has defaults runs cleanly');
select t.expect_value(format($$select items[1] from screen_layouts where org_id = %L and role = 'CHEF' and user_id is null$$, :'demo'),
  'seeding again never overwrites a default the venue has changed', 'units');
insert into auth.users (id, email, aud, role) values ('b0000000-0000-4000-8000-000000192099', 'newvenue192@test.local', 'authenticated', 'authenticated');
select t.expect_value($$select count(*)::text from screen_layouts l join organization_members m on m.organization_id = l.org_id
                         where m.user_id = 'b0000000-0000-4000-8000-000000192099' and l.surface = 'DASHBOARD' and l.user_id is null$$,
  'a venue created later gets the defaults too', '3');

set local role authenticated;
select '── the counts are the reader''s ──────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_value(format($$select (c->>'leave_to_decide') || '/' || (c->>'certificates_lapsing') from dashboard_counts(%L) c$$, :'demo'),
  'somebody with People access sees what is waiting', '1/1');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value(format($$select coalesce(c->>'leave_to_decide', 'not shared') || '/' || ((c->>'checks_open_today') ~ '^[0-9]+$')::text from dashboard_counts(%L) c$$, :'demo'),
  'without People access the count is "not shared", not zero; with Hygiene it is a number', 'not shared/true');
rollback;
