-- ---------------------------------------------------------------------------
-- 0289: a prep label, its expiry and housekeeping assignment, east of UTC
-- ---------------------------------------------------------------------------
-- Bali (UTC+8). A sauce with a 3-day life made at 07:00 local on day D is
-- made on D and used by D+3, expiring at midnight local after that, not at
-- 08:00. And an attendant rostered from 06:00 local can be given a room today.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set timezone = 'Asia/Makassar' where id = :'demo';
select (current_date - 1) as d \gset
select set_config('t.d', :'d', false);
-- "Today" for the room is the venue's (0290), not the session's: between
-- 16:00 and 24:00 UTC the two differ, and a shift dated by current_date
-- was yesterday's to the venue (this check went red at 16:30 UTC).
select public.venue_today(:'demo') as vt \gset

insert into sub_recipes (id, org_id, name, category, status, batch_yield_qty, batch_yield_unit, shelf_life_days)
values ('b0000000-0000-4000-8000-000002050001', :'demo', 'T205-Sauce', 'Sauces', 'ACTUAL', 1, 'l', 3);

-- The attendant (T-4) is rostered from 06:00 local today: 22:00 UTC yesterday.
delete from shifts where employee_id = (select id from employees where employee_number = 'T-4');
insert into shifts (org_id, employee_id, starts_at, ends_at, break_minutes, status)
values (:'demo', (select id from employees where employee_number = 'T-4'),
        (:'vt'::date + time '06:00') at time zone 'Asia/Makassar',
        (:'vt'::date + time '14:00') at time zone 'Asia/Makassar', 30, 'PUBLISHED');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
insert into production_records (org_id, sub_recipe_id, batches, batch_yield_qty, sub_recipe_version, unit, occurred_at, produced_by_email)
values (:'demo', 'b0000000-0000-4000-8000-000002050001', 1, 1, 1, 'l',
        (:'d'::date + time '07:00') at time zone 'Asia/Makassar', 'chef@test.local');

select t.expect_value($$select made_on || ' ' || use_by from prep_label where sub_recipe_id = 'b0000000-0000-4000-8000-000002050001'$$,
  'made at 07:00 local is made that day, and used by three days later',
  :'d'::text || ' ' || (:'d'::date + 3)::text);
select t.expect_value($$select (expires_at = ((current_setting('t.d')::date + 4)::timestamp at time zone 'Asia/Makassar'))::text
   from prep_shelf_life where item_name = 'T205-Sauce'$$,
  'and it expires at the venue''s midnight after the use-by day, not 08:00', 'true');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_ok($$insert into housekeeping_tasks (org_id, room_id, kind, standard_minutes, assigned_to)
    select (select id from organizations where name = 'Demo Kitchen'), r.id, 'DEPARTURE', 30,
           (select id from employees where employee_number = 'T-4')
      from rooms r where r.room_number = '900'$$,
  'an attendant whose shift starts at 06:00 local can be given a room today');

rollback;
