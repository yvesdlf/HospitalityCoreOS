-- ---------------------------------------------------------------------------
-- VER-002 and VER-003: flags, a person's decision on each, and the owner's
-- settings (0203)
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
\set rec '''b0000000-0000-4000-8000-000000136001'''
\set mine '''b0000000-0000-4000-8000-000000136002'''

-- Two readings: one somebody else completed, one the chef completed.
-- Out of limits as well as impossible, so each carries the breach's corrective action (0035).
insert into haccp_records (id, org_id, form_id, covers_date, values, breach, corrective_action, completed_by_email)
select :rec, :'demo', id, date '1999-04-01', '{"Walk-in chiller":"400"}'::jsonb, true, 'Re-probed', 'cook@demo.test'
  from haccp_forms where code = '3.7' and org_id = :'demo';
insert into haccp_records (id, org_id, form_id, covers_date, values, breach, corrective_action, completed_by_email)
select :mine, :'demo', id, date '1999-04-01', '{"Walk-in chiller":"500"}'::jsonb, true, 'Re-probed', 'chef@test.local'
  from haccp_forms where code = '3.7' and org_id = :'demo';

select '── every check starts off, and off means off ──────────────────';

select t.expect_value($$select count(*) || ':' || count(*) filter (where enabled) from verifier_settings
                         where org_id = (select id from organizations where name = 'Demo Kitchen')$$,
  'a venue has all seven checks, every one switched off', '7:0');
select t.expect_value($$select (select array_agg(check_key order by check_key) from verifier_settings
                                 where org_id = (select id from organizations where name = 'Demo Kitchen'))
                              = (select array_agg(k order by k) from unnest(public.verifier_check_keys()) k)$$::text,
  'the seeded checks are exactly the known ones', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
select t.expect_refused($$insert into verifier_flags (org_id, check_key, rules_version, record_table, record_id, detail, inputs)
  values ((select id from organizations where name = 'Demo Kitchen'), 'READING_IMPOSSIBLE', 'rules-1', 'haccp_records',
          'b0000000-0000-4000-8000-000000136001', 'Reads 400 °C', '{"c": 400}')$$,
  'a check that is off cannot raise a flag, whatever a device has cached', 'switched off');

select '── the owner switches a check on, and it is audited ─────────────';

select t.expect_rows($$update verifier_settings set enabled = true
                         where check_key = 'READING_IMPOSSIBLE'$$,
  'a chef cannot switch a check on: row security shows no row to change', 0);
reset role;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_rows($$update verifier_settings set enabled = true, threshold = 120
                         where org_id = (select id from organizations where name = 'Demo Kitchen') and check_key = 'READING_IMPOSSIBLE'$$,
  'the owner switches it on', 1);
select t.expect_refused($$update verifier_settings set check_key = 'COUNT_TWICE'
                         where org_id = (select id from organizations where name = 'Demo Kitchen') and check_key = 'READING_IMPOSSIBLE'$$,
  'a setting cannot be turned into another check', 'permission denied');
reset role;
select t.act_as_nobody();
select t.expect_value($$select string_agg(field_name || '=' || coalesce(new_value, '?'), ',' order by field_name) || ' by ' || min(changed_by_email)
                         from field_changes where table_name = 'verifier_settings' and action = 'UPDATE'
                          and record_id = (select id from verifier_settings
                                          where org_id = (select id from organizations where name = 'Demo Kitchen') and check_key = 'READING_IMPOSSIBLE')$$,
  'the change is in the field audit, with who made it', 'enabled=true,threshold=120.00 by owner@test.local');

select '── a flag: one per finding, about the record ───────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
insert into verifier_flags (org_id, check_key, rules_version, record_table, record_id, detail, inputs)
values (gen_random_uuid(), 'READING_IMPOSSIBLE', 'rules-1', 'haccp_records', :rec, 'Reads 400 °C', '{"high": 120, "c": 400}');
select t.expect_value($$select (org_id = (select id from organizations where name = 'Demo Kitchen'))::text || ':' || length(inputs_hash) || ':' || raised_by_email
                         from verifier_flags where record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'the flag belongs to its record''s venue, with a hash and who ran the check', 'true:64:chef@test.local');
select t.expect_refused($$insert into verifier_flags (org_id, check_key, rules_version, record_table, record_id, detail, inputs)
  values (gen_random_uuid(), 'READING_IMPOSSIBLE', 'rules-1', 'haccp_records',
          'b0000000-0000-4000-8000-000000136001', 'Reads 400 °C again', '{"c": 400, "high": 120}')$$,
  'the same finding with its keys in another order is the same flag', 'verifier_flags_once');
select t.expect_refused($$insert into verifier_flags (org_id, check_key, rules_version, record_table, record_id, detail, inputs)
  values (gen_random_uuid(), 'READING_IMPOSSIBLE', 'rules-1', 'haccp_records', gen_random_uuid(), 'x', '{}')$$,
  'a flag about no record is refused', 'no such record');
select t.expect_refused($$update verifier_flags set detail = 'fine really' where record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'a flag is not edited', 'permission denied');
select t.expect_refused($$delete from verifier_flags where record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'or deleted', 'permission denied');
select t.expect_refused($$update verifier_flag_outcomes set outcome = 'DISMISSED'$$,
  'nor is a decision changed afterwards', 'permission denied');

insert into verifier_flags (check_key, rules_version, record_table, record_id, detail, inputs, org_id)
values ('READING_IMPOSSIBLE', 'rules-1', 'haccp_records', :mine, 'Reads 500 °C', '{"high": 120, "c": 500}', :'demo');

select '── a person decides, once, and never on their own work ─────────';

select t.expect_refused($$insert into verifier_flag_outcomes (flag_id, outcome, reason)
  select id, 'DISMISSED', 'probe was fine' from verifier_flags where record_id = 'b0000000-0000-4000-8000-000000136002'$$,
  'the chef who completed the reading cannot decide its flag', 'own work');
select t.expect_refused($$insert into verifier_flag_outcomes (flag_id, outcome)
  select id, 'DISMISSED' from verifier_flags where record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'a dismissal says why', 'dismissal_has_a_reason');
insert into verifier_flag_outcomes (flag_id, outcome, reason)
select id, 'ACCEPTED', '  typed 400 for 4.0; cook re-took it  ' from verifier_flags where record_id = :rec;
select t.expect_value($$select o.outcome || ':' || o.reason || ':' || o.decided_by_email from verifier_flag_outcomes o
                         join verifier_flags f on f.id = o.flag_id where f.record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'the outcome is kept with who decided it', 'ACCEPTED:typed 400 for 4.0; cook re-took it:chef@test.local');
select t.expect_refused($$insert into verifier_flag_outcomes (flag_id, outcome, reason)
  select id, 'DISMISSED', 'changed my mind' from verifier_flags where record_id = 'b0000000-0000-4000-8000-000000136001'$$,
  'a decision is made once, not overwritten', 'verifier_flag_outcomes_once');
select t.expect_value($$select (select values ->> 'Walk-in chiller' from haccp_records where id = 'b0000000-0000-4000-8000-000000136001')$$,
  'the record itself is untouched: a flag is a suggestion', '400');

select '── who sees the queue ───────────────────────────────────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select (select count(*) from verifier_flags) || ':' || (select count(*) from verifier_settings)$$,
  'somebody without the verifier section sees no flags and no settings', '0:0');
select t.expect_refused($$insert into verifier_flag_outcomes (flag_id, outcome, reason)
  values (gen_random_uuid(), 'ACCEPTED', 'x')$$,
  'and decides nothing', 'no such flag');

rollback;
