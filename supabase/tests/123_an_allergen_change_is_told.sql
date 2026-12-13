-- ---------------------------------------------------------------------------
-- ALG-006: a dish's allergens change, the chefs are told, and the matrix
-- says it needs re-issuing (0186)
-- ---------------------------------------------------------------------------
-- chef@ CHEF, every section WRITE (fixtures). The notice is deferred to
-- commit, after may_contain is refreshed, so each step ends with SET
-- CONSTRAINTS ALL IMMEDIATE to fire it inside this rolled-back transaction.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-123', true);

insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, allergens) values
  ('b0000000-0000-4000-8000-000000123001', :'demo', 'T-Soup-123', 'Mains', 'NEW', 1, 'portion', '{CELERY}'),
  ('b0000000-0000-4000-8000-000000123002', :'demo', 'T-Old-123',  'Mains', 'NEW', 1, 'portion', '{}');
update recipes set status = 'DISCONTINUED' where id = 'b0000000-0000-4000-8000-000000123002';
-- The matrix was issued just before this transaction's changes (written as
-- the service would, so the time can be set). Not yesterday: the demo seed
-- moves allergens on dozens of dishes when it runs, and those would count.
insert into allergen_matrix_issues (org_id, issued_at, issued_by_email)
values (:'demo', now() - interval '1 millisecond', 'owner@test.local');
set constraints all immediate; set constraints all deferred;
delete from notifications where kind = 'ALLERGENS_CHANGED';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;

select '── a change is told, once, saying what moved ─────────────────────';

update recipes set allergens = '{CELERY,MILK}' where id = 'b0000000-0000-4000-8000-000000123001';
update recipes set internal_notes = 'T-stir' where id = 'b0000000-0000-4000-8000-000000123001';
set constraints all immediate; set constraints all deferred;
reset role;
select t.expect_value($$select count(*)::text || ' ' || max(audience_role::text) || ' ' || max(subject)
                          from notifications where kind = 'ALLERGENS_CHANGED'$$,
  'one notice to the chefs naming the dish and what was added',
  '1 CHEF Allergens changed on T-Soup-123: now contains milk');
set local role authenticated;

select '── a chef with no People access still reads it ───────────────────';

reset role;
insert into member_access (org_id, user_id, section_code, level)
values ((select id from organizations where name = 'Demo Kitchen'), 'a0000000-0000-0000-0000-000000000003', 'RECIPES', 'READ')
on conflict (org_id, user_id, section_code) where business_unit_id is null do update set level = 'READ';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
set local role authenticated;
select t.expect_value($$select count(*)::text from notifications where kind = 'ALLERGENS_CHANGED'$$,
  'somebody who reads recipes and not People sees the notice', '1');
select t.expect_value($$select notification_section('PRODUCT_DISCONTINUED') || ' ' || notification_section('PRICE_MOVED')$$,
  'a discontinued product is filed with recipes, a price move with costs', 'RECIPES COSTS');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── the matrix knows it is out of date ────────────────────────────';

select t.expect_value($$select (allergen_matrix_state((select id from organizations where name = 'Demo Kitchen')) ->> 'changed_since_issue')$$,
  'the dish is listed as changed since the matrix was issued', '["T-Soup-123"]');

select '── nothing to tell when nothing moved, or the dish is off the menu ─';

update recipes set name = 'T-Soup-123b' where id = 'b0000000-0000-4000-8000-000000123001';
update recipes set allergens = '{EGGS}' where id = 'b0000000-0000-4000-8000-000000123002';
set constraints all immediate; set constraints all deferred;
reset role;
select t.expect_value($$select count(*)::text from notifications where kind = 'ALLERGENS_CHANGED'$$,
  'a rename and a discontinued dish tell nobody', '1');
set local role authenticated;

select '── issuing the matrix again clears it, and is a record ───────────';

insert into allergen_matrix_issues (org_id, issued_by_email) values (:'demo', 'someone@else');
select t.expect_value($$select issued_by_email from allergen_matrix_issues order by issued_at desc limit 1$$,
  'who issued it is the person signed in', 'chef@test.local');
select t.expect_value($$select (allergen_matrix_state((select id from organizations where name = 'Demo Kitchen')) ->> 'changed_since_issue')$$,
  'and nothing has changed since', '[]');
select t.expect_refused($$update allergen_matrix_issues set issued_at = now() - interval '9 days'$$,
  'an issue is not back-dated', 'permission denied');
select t.expect_refused($$delete from allergen_matrix_issues$$,
  'nor deleted', 'permission denied');

-- The whole file is one transaction, so the notice from the first step is
-- the one this transaction's later changes join.
select '── many dishes in one save share one notice ──────────────────────';

update recipes set allergens = '{CELERY,MILK,EGGS}' where id = 'b0000000-0000-4000-8000-000000123001';
insert into recipes (id, org_id, name, category, status, yield_qty, yield_unit, allergens) values
  ('b0000000-0000-4000-8000-000000123003', (select id from organizations where name = 'Demo Kitchen'),
   'T-Bread-123', 'Mains', 'NEW', 1, 'portion', '{}');
update recipes set allergens = '{EGGS}' where id = 'b0000000-0000-4000-8000-000000123003';
set constraints all immediate; set constraints all deferred;
reset role;
select t.expect_value($$select count(*)::text || ' ' || max(subject) || ' ' ||
                               (max(body) like '%T-Bread-123: now contains eggs%')::text
                          from notifications where kind = 'ALLERGENS_CHANGED'$$,
  'two dishes changed in one transaction make one notice listing both', '1 Allergens changed on 2 dishes true');
set local role authenticated;

select '── another venue learns nothing ──────────────────────────────────';

select t.act_as_nobody();
select t.expect_refused($$select allergen_matrix_state((select id from organizations where name = 'Demo Kitchen'))$$,
  'somebody with no venue cannot read its matrix state', 'not a member');

rollback;
