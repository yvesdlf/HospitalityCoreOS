-- ---------------------------------------------------------------------------
-- PPL-008: passing your own course issues your certificate, even if you
-- cannot edit People
-- ---------------------------------------------------------------------------
-- mark_quiz_attempt (0083) completes the assignment on a pass, and that
-- issues the certificate (0034). Both tables carry the People write guard
-- (0045). A portal employee is not a member, so the guard waves them through
-- (AGENTS §7). But a member who is also an employee, such as a sous chef with
-- Kitchen access and no People access, passed and was refused with "you do not
-- have edit access to People". The whole attempt rolled back, the screen said
-- the exam failed, and the rota went on refusing someone who had passed
-- (0026). Test 201 found it. Nothing had exercised the pass.
--
-- The guard is not loosened. Exactly two writes are let past it: the
-- completion of this person's own assignment and the certificate it issues,
-- in the transaction where mark_quiz_attempt verified their own paper against
-- the course's pass mark. mark_quiz_attempt sets hcos.own_exam_pass to the
-- employee's id, transaction-local, and only after those checks. A client
-- cannot set an hcos.* setting through the API, and the guard compares it to
-- the row's own employee, so the setting cannot be pointed at anybody else.
--
-- The guard triggers keep their <table>_section_guard names, which 0126 and
-- tests 25 and 66 look up. Only the event that needs the exception moves to a
-- second trigger with a WHEN clause. PostgreSQL cannot have a WHEN clause on
-- NEW in a trigger that also fires on DELETE, hence the split.
-- ---------------------------------------------------------------------------

drop trigger if exists training_assignments_section_guard on public.training_assignments;
create trigger training_assignments_section_guard
  before insert or delete on public.training_assignments
  for each row execute function public.require_section_write('PEOPLE');
create trigger training_assignments_section_guard_update
  before update on public.training_assignments
  for each row
  when (current_setting('hcos.own_exam_pass', true) is distinct from new.employee_id::text)
  execute function public.require_section_write('PEOPLE');

drop trigger if exists employee_certifications_section_guard on public.employee_certifications;
create trigger employee_certifications_section_guard
  before update or delete on public.employee_certifications
  for each row execute function public.require_section_write('PEOPLE');
create trigger employee_certifications_section_guard_insert
  before insert on public.employee_certifications
  for each row
  when (current_setting('hcos.own_exam_pass', true) is distinct from new.employee_id::text)
  execute function public.require_section_write('PEOPLE');

-- The 0083 body as it stands, plus the setting around the completing update.
CREATE OR REPLACE FUNCTION public.mark_quiz_attempt(p_course uuid, p_employee uuid, p_answers jsonb, p_pass_mark numeric DEFAULT 80)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  total integer; correct integer := 0; q record; given integer;
  pct numeric; target_org uuid; own boolean;
begin
  select e.org_id into target_org from public.employees e where e.id = p_employee;
  if target_org is null then raise exception 'employee not found'; end if;

  own := (p_employee = public.auth_employee_id());

  -- Your own paper, or you are entitled to record one for somebody else.
  if not own and not public.auth_can_write(target_org) then
    raise exception 'not allowed to record an attempt here';
  end if;

  -- And it must actually have been set for them, or anybody could sit — and
  -- pass — a course nobody asked them to do, and collect the certificate.
  if own and not exists (
    select 1 from public.training_assignments a
     where a.course_id = p_course and a.employee_id = p_employee
  ) then
    raise exception 'that course has not been assigned to you';
  end if;

  -- The pass mark is the course's, not the caller's: an employee marking
  -- their own paper sent 80 because the screen did, and could have sent 0.
  select c.pass_mark into p_pass_mark from public.training_courses c where c.id = p_course;

  select count(*) into total from public.quiz_questions where course_id = p_course;
  if total = 0 then raise exception 'that course has no questions'; end if;

  for q in select id, correct_index from public.quiz_questions
            where course_id = p_course loop
    given := (p_answers ->> q.id::text)::integer;
    if given is not null and given = q.correct_index then
      correct := correct + 1;
    end if;
  end loop;

  pct := round((correct::numeric / total) * 100, 2);

  insert into public.quiz_attempts
    (org_id, course_id, employee_id, answers, score, passed)
  values (target_org, p_course, p_employee, p_answers, pct, pct >= p_pass_mark);

  -- A pass completes the assignment, which issues the certificate.
  if pct >= p_pass_mark then
    -- 0285: own paper, verified above, may complete itself past the guard.
    if own then
      perform set_config('hcos.own_exam_pass', p_employee::text, true);
    end if;
    update public.training_assignments
       set completed_on = current_date, score = pct, passed = true
     where course_id = p_course and employee_id = p_employee
       and completed_on is null;
    perform set_config('hcos.own_exam_pass', '', true);
  end if;

  return jsonb_build_object(
    'score', pct, 'correct', correct, 'total', total, 'passed', pct >= p_pass_mark);
end;
$function$;
