-- ---------------------------------------------------------------------------
-- INC-002: comments and mentions (0253, 0254)
-- ---------------------------------------------------------------------------
--   chef@   every section
--   admin@  ADMIN member, mentioned
--   staff@  member through the portal only (employee T-5), no sections
--   out@    a sign-in with no venue
--
-- A recipe is read by every member (its tenant_read policy), so its comments
-- are too; a purchase order needs Purchasing, and its comments follow.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as recipe from recipes where org_id = :'demo' order by name limit 1 \gset
select id as po from purchase_orders where org_id = :'demo' order by created_at limit 1 \gset
select id as t1 from employees where employee_number = 'T-1' and org_id = :'demo' \gset
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001a1', 'admin@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now())
on conflict do nothing;
insert into organization_members (organization_id, user_id, role)
values (:'demo', 'a0000000-0000-0000-0000-0000000001a1', 'ADMIN')
on conflict do nothing;
insert into auth.users (id, email, instance_id, aud, role, email_confirmed_at)
values ('a0000000-0000-0000-0000-0000000001b1', 'out@test.local',
        '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', now())
on conflict do nothing;
insert into incidents (id, org_id, kind, severity, summary, employee_id) values
  ('b0000000-0000-4000-8000-000000176001', :'demo', 'INJURY', 'MODERATE', 'T-176 Burn on the forearm', :'t1');
select set_config('t.recipe', :'recipe', false), set_config('t.po', :'po', false);

set local role authenticated;

select '── a comment, and who is told ────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into record_comments (org_id, entity_type, entity_id, body, mentions)
    select org_id, 'RECIPE', id, 'T-176 Can we swap the cream for crème fraîche?',
           array['a0000000-0000-0000-0000-0000000001a1', 'a0000000-0000-0000-0000-000000000002']::uuid[]
      from recipes where id = current_setting('t.recipe')::uuid$$,
  'a comment on a recipe, mentioning a colleague and myself', 1);
select t.expect_value($$select author_email from record_comments where body like 'T-176 Can we%'$$,
  'signed by whoever wrote it, from the session', 'chef@test.local');
select t.expect_refused($$insert into record_comments (org_id, entity_type, entity_id, body, mentions)
    select org_id, 'RECIPE', id, 'T-176 x', array['a0000000-0000-0000-0000-0000000001b1']::uuid[]
      from recipes where id = current_setting('t.recipe')::uuid$$,
  'mentioning somebody outside the venue is refused, not dropped', 'member of this venue');
select t.expect_refused($$update record_comments set body = 'T-176 changed' where body like 'T-176 Can we%'$$,
  'what was said is not edited', 'permission denied');
select t.expect_refused($$delete from record_comments where body like 'T-176 Can we%'$$,
  'nor removed', 'permission denied');
reset role;
select t.expect_value($$select string_agg(audience_user_id::text || ' ' || kind, ', ') from notifications where body like 'T-176 Can we%'$$,
  'the colleague is told, by a notice in the recipe''s section; the author is not', 'a0000000-0000-0000-0000-0000000001a1 MENTIONED_RECIPE');
set local role authenticated;

select '── a purchase order ──────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows($$insert into record_comments (org_id, entity_type, entity_id, body, mentions)
    select org_id, 'PURCHASE_ORDER', id, 'T-176 Supplier says Thursday', array['a0000000-0000-0000-0000-0000000001a1']::uuid[]
      from purchase_orders where id = current_setting('t.po')::uuid$$,
  'an order can be discussed too', 1);
select t.expect_refused($$insert into record_comments (org_id, entity_type, entity_id, body)
    values ((select id from organizations where name = 'Demo Kitchen'), 'PURCHASE_ORDER', gen_random_uuid(), 'T-176 nowhere')$$,
  'but not a record that does not exist', 'row-level security');

select '── who reads a thread ────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from record_comments where body like 'T-176 Can we%'$$,
  'every member reads a recipe, so every member reads its comments', '1');
select t.expect_value($$select count(*)::text from record_comments where body like 'T-176 Supplier%'$$,
  'but somebody without Purchasing cannot read an order''s', '0');
select t.expect_refused($$insert into record_comments (org_id, entity_type, entity_id, body)
    values ((select id from organizations where name = 'Demo Kitchen'), 'PURCHASE_ORDER', current_setting('t.po')::uuid, 'T-176 from outside')$$,
  'nor add to them', 'row-level security');
select t.act_as('a0000000-0000-0000-0000-0000000001b1', 'out@test.local');
select t.expect_value($$select count(*)::text from record_comments$$,
  'and a sign-in with no venue reads none', '0');

select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select '── a health incident ─────────────────────────────────────────────';
select t.expect_rows($$insert into record_comments (org_id, entity_type, entity_id, body, mentions)
    values ((select id from organizations where name = 'Demo Kitchen'), 'INCIDENT', 'b0000000-0000-4000-8000-000000176001',
            'T-176 GP note received', array['a0000000-0000-0000-0000-000000000004']::uuid[])$$,
  'an injury can be discussed by somebody with People', 1);
reset role;
select t.expect_value($$select kind::text from notifications where body = 'T-176 GP note received'$$,
  'and the notice is filed under People', 'MENTIONED_HEALTH');
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_value($$select count(*)::text from notifications where body = 'T-176 GP note received'$$,
  'so a person mentioned without People cannot read even the notice', '0');
select t.expect_value($$select count(*)::text from record_comments where entity_id = 'b0000000-0000-4000-8000-000000176001'$$,
  'nor the thread', '0');

rollback;
