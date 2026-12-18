-- ---------------------------------------------------------------------------
-- PPL-001: a staff certificate about to lapse is chased (0269)
-- ---------------------------------------------------------------------------
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t1 from employees where org_id = :'demo' and employee_number = 'T-1' \gset
select id as t4 from employees where org_id = :'demo' and employee_number = 'T-4' \gset
delete from employee_certifications where org_id = :'demo';
update employees set employment_status = 'TERMINATED' where id = :'t4';
insert into employee_certifications (id, org_id, employee_id, kind, expires_on) values
  ('b0000000-0000-4000-8000-000000190001', :'demo', :'t1', 'T190-FOOD', current_date + 5),
  ('b0000000-0000-4000-8000-000000190002', :'demo', :'t1', 'T190-FIRST-AID', current_date + 20),
  ('b0000000-0000-4000-8000-000000190003', :'demo', :'t1', 'T190-PERMIT', current_date + 60),
  ('b0000000-0000-4000-8000-000000190004', :'demo', :'t1', 'T190-FAR', current_date + 200),
  ('b0000000-0000-4000-8000-000000190005', :'demo', :'t1', 'T190-PAST', current_date - 3),
  ('b0000000-0000-4000-8000-000000190006', :'demo', :'t4', 'T190-LEFT', current_date + 5);
delete from notifications where kind = 'CERTIFICATE_EXPIRING';

select t.expect_value($$select public.chase_certificate_expiries()::text$$,
  'three certificates are inside 90 days; the far, the past and the leaver''s are not chased', '3');
select t.expect_value($$select count(*)::text from notifications where kind = 'CERTIFICATE_EXPIRING' and audience_role = 'ADMIN'$$,
  'the managers are told of each', '3');
select t.expect_value($$select count(*)::text from notifications n join employees e on e.id = n.employee_id
                         where n.kind = 'CERTIFICATE_EXPIRING' and e.employee_number = 'T-1'$$,
  'and so is the person whose certificate it is', '3');
select t.expect_value($$select subject from notifications where kind = 'CERTIFICATE_EXPIRING' and audience_role = 'ADMIN' and entity_id = 'b0000000-0000-4000-8000-000000190001'$$,
  'saying whose, what and how long', 'Certified Technician: T190-FOOD runs out in 5 days');
select t.expect_value($$select public.chase_certificate_expiries()::text$$,
  'the next morning nobody is told the same thing twice', '0');
update employee_certifications set expires_on = current_date + 25 where id = 'b0000000-0000-4000-8000-000000190003';
select t.expect_value($$select public.chase_certificate_expiries()::text$$,
  'a certificate that crosses into 30 days is told again, once', '1');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select public.chase_certificate_expiries()$$,
  'nobody signed in runs the chaser by hand', 'permission denied');
rollback;
