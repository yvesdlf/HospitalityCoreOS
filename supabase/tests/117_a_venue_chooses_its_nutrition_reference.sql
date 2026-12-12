-- ---------------------------------------------------------------------------
-- NUT-002: a venue chooses its nutrition reference intakes (0179)
-- ---------------------------------------------------------------------------
-- owner@ OWNER of Demo Kitchen; chef@ CHEF with every section WRITE.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select set_config('hcos.change_reason', 'T-117', true);

select t.expect_value($$select nutrition_reference_code from organizations where name = 'Demo Kitchen'$$,
  'a venue starts on the EU/UK reference intakes', 'EU_FIC');

select '── a chef cannot change it ──────────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
set local role authenticated;
-- Row security hides the row from the update rather than raising, so the
-- count of rows changed is the refusal.
select t.expect_rows($$update organizations set nutrition_reference_code = 'US_FDA' where name = 'Demo Kitchen'$$,
  'a chef''s change touches no row', 0);

select '── the owner can, to a set the app has figures for ─────────────';

reset role;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
set local role authenticated;
select t.expect_refused($$update organizations set nutrition_reference_code = 'MADE_UP' where name = 'Demo Kitchen'$$,
  'a reference the app has no figures for is refused', 'organizations_nutrition_reference_known');
select t.expect_rows($$update organizations set nutrition_reference_code = 'US_FDA' where name = 'Demo Kitchen'$$,
  'the owner moves the venue to the US reference values', 1);
reset role;
select t.act_as_nobody();
select t.expect_value($$select nutrition_reference_code from organizations where name = 'Demo Kitchen'$$,
  'and it is stored', 'US_FDA');
select t.expect_value($$select coalesce(max(changed_by_email), '') from field_changes
   where table_name = 'organizations' and field_name = 'nutrition_reference_code' and new_value = 'US_FDA'$$,
  'and the change records who made it', 'owner@test.local');

rollback;
