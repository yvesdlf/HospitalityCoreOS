-- ---------------------------------------------------------------------------
-- RCP-004: a recipe goes live by the workflow, signed off by the executive
-- chef (or their deputy), never by the person who sent it (0160)
-- ---------------------------------------------------------------------------
-- owner@ is OWNER of Demo Kitchen; chef@, nobody@ and staff@ are CHEF.
-- For this file chef@ is the kitchen's named approver (the executive chef)
-- and staff@ their deputy (the sous chef). Five drafts:
--   T-ready     priced, with a line and a method; nobody@ will send it
--   T-unpriced  everything but a price
--   T-chefs     ready; the executive chef will send it
--   T-sidedoor  ready, never approved: the archive is not a way round review
--   T-fallback  ready; for a venue that has named no kitchen approver
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into recipes (id, org_id, name, status, menu_price, method) values
  ('c0000000-0000-4000-8000-000000000001', :'demo', 'T-ready',    'NEW', 42, '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000002', :'demo', 'T-unpriced', 'NEW', 0,  '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000003', :'demo', 'T-chefs',    'NEW', 42, '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000004', :'demo', 'T-sidedoor', 'NEW', 42, '{"Sear, rest, slice."}'),
  ('c0000000-0000-4000-8000-000000000005', :'demo', 'T-fallback', 'NEW', 42, '{"Sear, rest, slice."}');
insert into recipe_lines (org_id, recipe_id, line_number, product_id, nett_qty, nett_unit)
select :'demo', r, 1, (select id from products where org_id = :'demo' order by id limit 1), 1, 'kg'
  from unnest(array[
  'c0000000-0000-4000-8000-000000000001', 'c0000000-0000-4000-8000-000000000002',
  'c0000000-0000-4000-8000-000000000003', 'c0000000-0000-4000-8000-000000000004',
  'c0000000-0000-4000-8000-000000000005']::uuid[]) r;

insert into department_approvers (org_id, department_id, approver_email, deputy_email)
select :'demo', d.id, 'chef@test.local', 'staff@test.local' from departments d
 where d.org_id = :'demo' and d.code = 'KITCHEN'
on conflict (department_id) do update
  set approver_email = excluded.approver_email, deputy_email = excluded.deputy_email;

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000003', 'RECIPES', 'WRITE', null::uuid, 'T-works the pass')$$,
  'nobody@ may edit recipes');
select t.expect_ok($$select public.set_section_access('a0000000-0000-0000-0000-000000000004', 'RECIPES', 'WRITE', null::uuid, 'T-sous chef')$$,
  'and so may staff@');

select '── the workflow, not the dropdown ──────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused(format($$
  insert into recipes (org_id, name, status, menu_price) values (%L, 'T-born-live', 'ACTUAL', 10)$$, :'demo'),
  'a new recipe cannot be created already on the menu', 'starts as a draft');
select t.expect_refused($$
  update recipes set status = 'ACTUAL' where id = 'c0000000-0000-4000-8000-000000000001'$$,
  'a draft cannot go straight onto the menu', 'cannot go straight');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'PENDING', 'T-ready for tasting')$$,
  'a cook sends a dish for approval');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL')$$,
  'and cannot approve it', 'only the kitchen''s approver');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000002', 'PENDING')$$,
  'the unpriced dish is sent too');

select '── the executive chef signs it off ──────────────────────────────';

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL')$$,
  'not the owner: the kitchen signs off its own dishes', 'only the kitchen''s approver');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000002', 'ACTUAL')$$,
  'the executive chef cannot approve a dish with no price', 'needs a selling price');
select t.expect_value($$select status::text from recipes where id = 'c0000000-0000-4000-8000-000000000002'$$,
  'and it is still waiting', 'PENDING');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL', 'T-tasted, approved')$$,
  'the executive chef approves the cook''s dish, with a CHEF role and no admin rights');
select t.expect_value($$select status::text from recipes where id = 'c0000000-0000-4000-8000-000000000001'$$,
  'and it is on the menu', 'ACTUAL');
select t.expect_value($$
  select string_agg(concat_ws(' ', coalesce(from_status, '-'), to_status, coalesce(actor_email, '-'), note), ' / '
                    -- The fixture's create and submit share one transaction and
                    -- so one now(): ties are ordered by what happened first,
                    -- not by where the rows happened to land on disk.
                    order by created_at, (from_status is not null), (to_status = 'ACTUAL'))
    from recipe_status_events where recipe_id = 'c0000000-0000-4000-8000-000000000001'$$,
  'the database wrote the history, once per change, with who and the note',
  '- NEW - / NEW PENDING nobody@test.local T-ready for tasting / PENDING ACTUAL chef@test.local T-tasted, approved');

select '── never your own ───────────────────────────────────────────────';

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'PENDING')$$,
  'the executive chef sends a dish of their own');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'and cannot approve it', 'sent this recipe for approval cannot approve it');
select t.expect_refused($$update recipes set status = 'ACTUAL' where id = 'c0000000-0000-4000-8000-000000000003'$$,
  'nor by a direct update', 'cannot approve it');
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'the deputy approves it');

select '── a revision is approved the same way ─────────────────────────';

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'UPDATE')$$,
  'the deputy opens a revision');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'and cannot land their own revision', 'cannot approve it');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000003', 'ACTUAL')$$,
  'the executive chef lands it');

select '── the archive is not a way round review ───────────────────────';

select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000004', 'DISCONTINUED')$$,
  'a draft nobody has reviewed is archived');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000004', 'ACTUAL')$$,
  'and cannot come back straight onto the menu', 'never been approved');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'DISCONTINUED')$$,
  'a dish that was approved is archived');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000001', 'ACTUAL')$$,
  'and can come back for the season');

select '── a venue with no named approver falls back to a role ─────────';

reset role;
select t.act_as_nobody();
delete from department_approvers
 where org_id = :'demo' and department_id = (select id from departments where org_id = :'demo' and code = 'KITCHEN');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000005', 'PENDING')$$,
  'a cook sends a dish');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select set_recipe_status('c0000000-0000-4000-8000-000000000005', 'ACTUAL')$$,
  'with nobody named, a chef cannot approve', 'requires the ADMIN role');
select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$select set_recipe_status('c0000000-0000-4000-8000-000000000005', 'ACTUAL')$$,
  'and the owner can');

rollback;
