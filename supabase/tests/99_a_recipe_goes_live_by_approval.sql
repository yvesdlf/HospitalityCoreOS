-- ---------------------------------------------------------------------------
-- RCP-004: a recipe goes live by the workflow, with authority, approved by
-- somebody other than the person who sent it (0160)
-- ---------------------------------------------------------------------------
-- owner@ is OWNER of Demo Kitchen; chef@ and staff@ are CHEF. Three drafts:
--   T-ready    priced, with a line and a method
--   T-unpriced has everything but a price
--   T-owners   ready, and the owner will send it
--   T-sidedoor ready, never approved: the archive is not a way round review
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into recipes (id, org_id, name, status, menu_price, method) values
  ('c0000000-0000-4000-8000-000000000001', :'demo', 'T-ready',    'NEW', 42, '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000002', :'demo', 'T-unpriced', 'NEW', 0,  '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000003', :'demo', 'T-owners',   'NEW', 42, '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000004', :'demo', 'T-sidedoor', 'NEW', 42, '{"Sear, rest, slice."}');
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
select :'demo', r, 1, (select id from products where org_id = :'demo' order by id limit 1), 1, 'kg' from unnest(array[
  'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000004']::uuid[]) r;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select '── the workflow, not the dropdown ──────────────────────────────';

select t.expect_refused(format($$
  insert into recipes (org_id, name, status, menu_price) values (%L, 'T-born-live', 'ACTUAL', 10)$$, :'demo'),
  'a new recipe cannot be created already on the menu', 'starts as a draft');
select t.expect_refused($$
  update recipes set status = 'ACTUAL' where id = 'c0000000-0000-4000-8000-000000000001'$$,
  'a draft cannot go straight onto the menu', 'cannot go straight');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'PENDING', 'T-ready for tasting')$$,
  'the chef sends it for approval');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL')$$,
  'and cannot approve it: a chef has no approval authority', 'requires the ADMIN role');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000002', 'PENDING')$$,
  'the unpriced dish is sent too');

select '── going live needs the content ────────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000002', 'ACTUAL')$$,
  'the owner cannot approve a dish with no price', 'needs a selling price');
select t.expect_value($$select status::text from recipes where id = 'c0000000-0000-4000-8000-000000000002'$$,
  'and it is still waiting', 'PENDING');

select '── somebody else approves ───────────────────────────────────────';

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL', 'T-tasted, approved')$$,
  'the owner approves the chef''s dish');
select t.expect_value($$select status::text from recipes where id = 'c0000000-0000-4000-8000-000000000001'$$,
  'and it is on the menu', 'ACTUAL');
select t.expect_value($$
  select string_agg(concat_ws(' ', coalesce(from_status, '-'), to_status, coalesce(actor_email, '-'), note), ' / '
                    order by created_at, (to_status = 'ACTUAL'))
    from recipe_status_events where recipe_id = 'c0000000-0000-4000-8000-000000000001'$$,
  'the database wrote the history, once per change, with who and the note',
  '- NEW - / NEW PENDING chef@test.local T-ready for tasting / PENDING ACTUAL owner@test.local T-tasted, approved');

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'PENDING')$$,
  'the owner sends a dish of their own');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'and cannot approve it, owner or not', 'sent this recipe for approval cannot approve it');
select t.expect_refused($$update recipes set status = 'ACTUAL' where id = 'c0000000-0000-4000-8000-000000000003'$$,
  'nor by a direct update', 'cannot approve it');

select '── who approves is the venue''s policy ──────────────────────────';

select t.expect_ok($$select change_member_role('a0000000-0000-0000-0000-000000000004', 'ADMIN', 'T-runs the kitchen office')$$,
  'staff@ is made an admin');
select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000004', 'RECIPES', 'WRITE', null::uuid, 'T-runs the kitchen office')$$,
  'with edit rights to Recipes');
select t.expect_ok(format($$insert into approval_policies (org_id, document_type, min_amount, required_role)
  values (%L, 'RECIPE', 0, 'OWNER')$$, :'demo'),
  'the owner says only an owner approves recipes here');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'so an admin cannot', 'requires the OWNER role');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_rows($$delete from approval_policies where document_type = 'RECIPE'$$,
  'the owner withdraws that policy', 1);
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'with no recipe policy an admin approves the owner''s dish');

select '── the archive is not a way round review ───────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000004', 'DISCONTINUED')$$,
  'the owner archives a draft nobody has reviewed');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000004', 'ACTUAL')$$,
  'and cannot bring it back straight onto the menu', 'never been approved');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'DISCONTINUED')$$,
  'a dish that was approved is archived');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL')$$,
  'and can come back for the season');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');

select '── a revision is approved the same way ─────────────────────────';

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'UPDATE')$$,
  'the admin opens a revision');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'and cannot land their own revision', 'cannot approve it');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'the owner lands it');

rollback;
