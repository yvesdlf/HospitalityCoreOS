-- ---------------------------------------------------------------------------
-- HAC-003: the breach is the database's call (0156)
-- ---------------------------------------------------------------------------
-- The back office used to send `breach` from the browser. These try to file
-- an out-of-limit reading as clean, and read back what was stored.
-- ---------------------------------------------------------------------------

begin;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.fixture($$
  insert into haccp_forms (org_id, code, section, title, frequency, is_ccp, raises_job, fields)
  select o.id, 'T-HAC3', 'Cold chain', 'T-Walk-in log', 'DAILY', true, true,
         '[{"label":"Walk-in","type":"number","unit":"°C","min":0,"max":5},
           {"label":"Notes","type":"text"}]'::jsonb
    from organizations o where o.name='Demo Kitchen' limit 1 $$);

select '── breach: a reading outside its limit is a breach ──────────────';

select t.expect_refused($$
  insert into haccp_records (form_id, covers_date, values, breach, completed_by_email)
  select id, current_date, '{"Walk-in": "9"}'::jsonb, false, 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a client that says "no breach" for 9 °C with no action is refused',
  'a breach must record what was done about it');

select t.expect_rows($$
  insert into haccp_records (form_id, covers_date, values, breach, corrective_action, completed_by_email)
  select id, current_date, '{"Walk-in": "9"}'::jsonb, false, 'T-moved stock to walk-in 2', 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'with an action it is recorded', 1);

select t.expect_value($$
  select breach::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date$$,
  'and stored as a breach, whatever the client said', 'true');

select t.expect_value($$
  select breach_detail from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date$$,
  'naming the reading and its limit', 'Walk-in read 9 °C, above its limit of 5 °C');

select t.expect_value($$
  select (raised_request_id is not null)::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date$$,
  'and the breach opens a request, because the later triggers saw it', 'true');

select '── breach: below the minimum, decimal comma ─────────────────────';

select t.expect_rows($$
  insert into haccp_records (form_id, covers_date, values, corrective_action, completed_by_email)
  select id, current_date - 1, '{"Walk-in": "-1,5"}'::jsonb, 'T-thermostat reset', 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a reading below the minimum is recorded with its action', 1);
select t.expect_value($$
  select breach::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date - 1$$,
  'and is a breach', 'true');

select '── breach: a clean reading stays clean ──────────────────────────';

select t.expect_rows($$
  insert into haccp_records (form_id, covers_date, values, completed_by_email)
  select id, current_date - 2, '{"Walk-in": "3", "Notes": "fine"}'::jsonb, 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a reading inside the limit is recorded', 1);
select t.expect_value($$
  select breach::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date - 2$$,
  'and is not a breach', 'false');

select t.expect_rows($$
  insert into haccp_records (form_id, covers_date, values, completed_by_email)
  select id, current_date - 3, '{"Walk-in": ""}'::jsonb, 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a blank reading is recorded', 1);
select t.expect_value($$
  select breach::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date - 3$$,
  'and a blank is "not read", not zero and not a breach', 'false');

select '── breach: a person may still flag what the form cannot measure ─';

select t.expect_rows($$
  insert into haccp_records (form_id, covers_date, values, breach, breach_detail, corrective_action, completed_by_email)
  select id, current_date - 4, '{"Walk-in": "4"}'::jsonb, true, 'T-door seal torn',
         'T-maintenance called', 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a breach the limits did not catch is recorded', 1);
select t.expect_value($$
  select breach::text || ' / ' || breach_detail from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date - 4$$,
  'and kept as the person wrote it', 'true / T-door seal torn');

select '── breach: an edit cannot launder a reading ─────────────────────';

-- Since 0184 a reading cannot be edited at all, which is the stronger form of
-- this rule: before it, an edit to an out-of-limit value was re-judged and
-- became a breach, and these checks asserted that.
select t.expect_refused($$
  update haccp_records set values='{"Walk-in": "12"}'::jsonb, corrective_action='T-binned'
   where form_id=(select id from haccp_forms where code='T-HAC3') and covers_date=current_date - 2$$,
  'a recorded reading is not edited, in or out of limits', 'cannot be changed');
select t.expect_refused($$
  update haccp_records set breach=false
   where form_id=(select id from haccp_forms where code='T-HAC3') and covers_date=current_date - 4$$,
  'nor is a breach set back to false', 'cannot be changed');
select t.expect_value($$
  select breach::text from haccp_records r join haccp_forms f on f.id=r.form_id
   where f.code='T-HAC3' and r.covers_date=current_date - 4$$,
  'so it stays a breach', 'true');

select t.expect_refused($$
  insert into haccp_records (form_id, covers_date, values, corrective_action, completed_by_email)
  select id, current_date - 5, '{"Walk-in": "cold"}'::jsonb, 'T-x', 'chef@test.local'
    from haccp_forms where code='T-HAC3'$$,
  'a reading that is not a number is refused', 'must be a number');

select '── breach: the helper is not callable from outside ──────────────';

set local role authenticated;
select t.expect_fail($$
  select public.haccp_limit_problems((select id from haccp_forms where code='T-HAC3'), '{}'::jsonb)$$,
  'a signed-in user cannot read a form''s limits through the helper');
reset role;

rollback;
