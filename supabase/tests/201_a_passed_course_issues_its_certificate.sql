-- ---------------------------------------------------------------------------
-- PPL-008: passing a course's quiz completes it, and completing it issues the
-- certificate, with the expiry the course sets
-- ---------------------------------------------------------------------------
-- issue_certificate_on_completion (0034) is what turns training into a
-- certificate the rota reads (0026). It had no test: the rota refusing a
-- person who passed last week was the failure it was written to prevent, and
-- nothing would have noticed it being dropped.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
reset role;
insert into training_courses (id, org_id, code, title, grants_certification, valid_months, pass_mark) values
  ('b0000000-0000-4000-8000-000000201001', :'demo', 'T201-FH', 'Food hygiene', 'FOOD_HYGIENE_L2', 24, 100),
  ('b0000000-0000-4000-8000-000000201002', :'demo', 'T201-INFO', 'Induction', null, null, 50),
  ('b0000000-0000-4000-8000-000000201003', :'demo', 'T201-NOT', 'Not assigned', 'FORKLIFT', 12, 50);
insert into quiz_questions (id, org_id, course_id, prompt, options, correct_index) values
  ('b0000000-0000-4000-8000-000000201101', :'demo', 'b0000000-0000-4000-8000-000000201001', 'Chill to', array['8','5'], 1),
  ('b0000000-0000-4000-8000-000000201102', :'demo', 'b0000000-0000-4000-8000-000000201001', 'Hot hold at', array['63','50'], 0),
  ('b0000000-0000-4000-8000-000000201103', :'demo', 'b0000000-0000-4000-8000-000000201002', 'Fire exit', array['here','there'], 0),
  ('b0000000-0000-4000-8000-000000201104', :'demo', 'b0000000-0000-4000-8000-000000201003', 'Lift', array['a','b'], 0);
insert into training_assignments (org_id, course_id, employee_id)
select :'demo', c, (select id from employees where employee_number = 'T-5')
  from unnest(array['b0000000-0000-4000-8000-000000201001', 'b0000000-0000-4000-8000-000000201002']::uuid[]) c;

-- staff@ is T-5, sitting their own papers.
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');

select t.expect_value($$select (mark_quiz_attempt('b0000000-0000-4000-8000-000000201001', auth_employee_id(),
    '{"b0000000-0000-4000-8000-000000201101": 1, "b0000000-0000-4000-8000-000000201102": 1}') ->> 'passed')$$,
  'half right against a pass mark of 100 is a fail', 'false');
reset role;
select t.expect_value($$select count(*)::text from employee_certifications
   where employee_id = (select id from employees where employee_number = 'T-5') and kind = 'FOOD_HYGIENE_L2'$$,
  'and a fail issues nothing', '0');
select t.expect_value($$select coalesce(completed_on::text, 'open') from training_assignments
   where course_id = 'b0000000-0000-4000-8000-000000201001'$$,
  'and leaves the course open', 'open');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select (mark_quiz_attempt('b0000000-0000-4000-8000-000000201001', auth_employee_id(),
    '{"b0000000-0000-4000-8000-000000201101": 1, "b0000000-0000-4000-8000-000000201102": 0}') ->> 'passed')$$,
  'all right is a pass', 'true');
reset role;
select t.expect_value($$select passed::text || ' ' || score::text || ' ' || (completed_on = current_date)::text from training_assignments
   where course_id = 'b0000000-0000-4000-8000-000000201001'$$,
  'the pass completes the course, with its score', 'true 100.00 true');
select t.expect_value($$select issued_on::text || ' ' || expires_on::text from employee_certifications
   where employee_id = (select id from employees where employee_number = 'T-5') and kind = 'FOOD_HYGIENE_L2'$$,
  'and issues the certificate it grants, expiring when the course says',
  current_date::text || ' ' || (current_date + interval '24 months')::date::text);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_ok($$select mark_quiz_attempt('b0000000-0000-4000-8000-000000201001', auth_employee_id(),
    '{"b0000000-0000-4000-8000-000000201101": 1, "b0000000-0000-4000-8000-000000201102": 0}')$$,
  'sitting it again is allowed');
reset role;
select t.expect_value($$select count(*)::text from employee_certifications
   where employee_id = (select id from employees where employee_number = 'T-5') and kind = 'FOOD_HYGIENE_L2'$$,
  'but does not issue a second certificate', '1');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select (mark_quiz_attempt('b0000000-0000-4000-8000-000000201002', auth_employee_id(),
    '{"b0000000-0000-4000-8000-000000201103": 0}') ->> 'passed')$$,
  'a course that grants nothing can be passed', 'true');
select t.expect_refused($$select mark_quiz_attempt('b0000000-0000-4000-8000-000000201003', auth_employee_id(),
    '{"b0000000-0000-4000-8000-000000201104": 0}')$$,
  'a course nobody set cannot be sat for its certificate', 'has not been assigned to you');
reset role;
select t.expect_value($$select count(*)::text from employee_certifications
   where employee_id = (select id from employees where employee_number = 'T-5') and kind in ('FORKLIFT')
      or (employee_id = (select id from employees where employee_number = 'T-5') and reference like 'Training b0000000-0000-4000-8000-000000201002')$$,
  'and neither issues a certificate', '0');

-- The exception is only the pass. The guard still stands for everything else.
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$insert into employee_certifications (org_id, employee_id, kind, expires_on)
    values ((select id from organizations where name = 'Demo Kitchen'), auth_employee_id(), 'FORKLIFT', current_date + 365)$$,
  'straight after a pass, a member without People still cannot write themselves a certificate', 'edit access to People');
select t.expect_refused($$update training_assignments set completed_on = current_date, passed = true
    where course_id = 'b0000000-0000-4000-8000-000000201001'$$,
  'nor edit their own completed course', 'edit access to People');
select t.expect_value($$select coalesce(nullif(current_setting('hcos.own_exam_pass', true), ''), 'cleared')$$,
  'and the pass leaves nothing set behind it', 'cleared');
reset role;

rollback;
