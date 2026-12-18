-- ---------------------------------------------------------------------------
-- SRF-005: a preparation's own shelf life, a warning at 75 %, and expired (0210)
-- ---------------------------------------------------------------------------
-- The batches are dated against today's UTC midnight so their state does not
-- depend on the hour the suite runs:
--   a 7-day item made at noon 7 days ago is between 87 % and 100 % through;
--   a 30-day item made an hour ago is barely started;
--   a 2-day item made 10 days ago is long past its use-by.
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit, shelf_life_days)
values ('b0000000-0000-4000-8000-000001410001', :'demo', 'T141-Week', 'Sauces', 'ACTUAL', 1, 'l', 7),
       ('b0000000-0000-4000-8000-000001410002', :'demo', 'T141-Month', 'Pickles', 'ACTUAL', 1, 'l', 30),
       ('b0000000-0000-4000-8000-000001410003', :'demo', 'T141-Short', 'Salads', 'ACTUAL', 1, 'kg', 2);

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

insert into production_records (org_id, sub_recipe_id, batches, batch_yield_qty, sub_recipe_version, unit, occurred_at, produced_by_email)
values (:'demo', 'b0000000-0000-4000-8000-000001410001', 1, 1, 1, 'l',
        (date_trunc('day', now() at time zone 'UTC') - interval '7 days' + interval '12 hours') at time zone 'UTC', 'chef@test.local'),
       (:'demo', 'b0000000-0000-4000-8000-000001410002', 1, 1, 1, 'l', now() - interval '1 hour', 'chef@test.local'),
       (:'demo', 'b0000000-0000-4000-8000-000001410003', 1, 1, 1, 'kg',
        (date_trunc('day', now() at time zone 'UTC') - interval '10 days' + interval '12 hours') at time zone 'UTC', 'chef@test.local');

select t.expect_value($$select (use_by - made_on)::text from prep_label where sub_recipe_id = 'b0000000-0000-4000-8000-000001410001'$$,
  'the label''s use-by follows the preparation''s own shelf life, not the venue''s one figure', '7');

select t.expect_value($$select string_agg(item_name || ':' || state, ' ' order by item_name)
                         from prep_shelf_life where item_name like 'T141-%'$$,
  'each batch says whether it is fresh, to be used soon, or past its use-by',
  'T141-Month:FRESH T141-Short:EXPIRED T141-Week:USE_SOON');

select t.expect_value($$select (use_soon_from < now() and now() < expires_at)::text
                         from prep_shelf_life where item_name = 'T141-Week'$$,
  'use soon is from three quarters of the way to the end of the use-by day', 'true');

select t.expect_refused($$update sub_recipes set shelf_life_days = 0 where id = 'b0000000-0000-4000-8000-000001410002'$$,
  'a shelf life of no days is refused', 'sub_recipes_shelf_life_positive');

rollback;
