-- ---------------------------------------------------------------------------
-- Optional demo: a week of food-safety records, a daily log, kiosk PINs and
-- lapsing certificates, for trying the screens by hand. Not part of seed_local_demo.sh, because the
-- visual baselines are taken from that database.
--
--   psql "$DB" -f supabase/seed_kitchen_demo.sql
--
-- Invented figures, generic names. Every record here goes through the same
-- triggers as one typed in: a reading out of limits is a breach because the
-- database says so, not because this file does.
-- ---------------------------------------------------------------------------
begin;
select set_config('hcos.change_reason', 'kitchen demo seed', true);

-- Today's checks, as the hourly job would make them.
select public.generate_haccp_tasks(o.id, current_date) from organizations o where o.name = 'Demo Kitchen';

-- Fridge and freezer temperatures, morning and evening, for the past six
-- days; yesterday evening the larder fridge read 8 °C.
insert into haccp_records (org_id, form_id, covers_date, shift, values, breach, breach_detail, corrective_action, completed_by_email, completed_at)
select f.org_id, f.id, d::date, s.shift,
       jsonb_build_object('Walk-in chiller', 3 + (extract(day from d)::int % 2),
                          'Larder fridge', case when d::date = current_date - 1 and s.shift = 'PM' then 8 else 4 end,
                          'Bar fridge', 4, 'Freezer', -20),
       d::date = current_date - 1 and s.shift = 'PM',
       case when d::date = current_date - 1 and s.shift = 'PM' then 'Larder fridge at 8 °C' end,
       case when d::date = current_date - 1 and s.shift = 'PM' then 'Door left open after delivery. Stock moved to the walk-in, fridge back to 4 °C within the hour.' end,
       'demo@culinarycore.local', d + s.at
  from haccp_forms f
  join organizations o on o.id = f.org_id and o.name = 'Demo Kitchen'
  cross join generate_series(current_date - 6, current_date - 1, interval '1 day') d
  cross join (values ('AM', interval '8 hours'), ('PM', interval '18 hours')) s(shift, at)
 where f.code = '3.7';

-- A cooling record from yesterday that missed the 90-minute limit; the
-- database refuses a breach with no corrective action, so it has one.
insert into haccp_records (org_id, form_id, covers_date, shift, values, breach, breach_detail, corrective_action, completed_by_email, completed_at)
select f.org_id, f.id, current_date - 1, 'PM',
       '{"Dish": "Beef stock", "Temperature at start": 82, "Temperature after 90 minutes": 14, "Time started": "15:30"}'::jsonb,
       true, 'Beef stock at 14 °C after 90 minutes', 'Batch discarded; the next batch split into shallow trays in the blast chiller.', 'demo@culinarycore.local', current_date - 1 + interval '17 hours'
  from haccp_forms f join organizations o on o.id = f.org_id and o.name = 'Demo Kitchen'
 where f.code = '3.2';

-- Yesterday's daily log, started and written up, not yet submitted.
insert into daily_logs (org_id, on_date, summary, started_by_email)
select o.id, current_date - 1,
       'Steady lunch, busy dinner (two large tables). Larder fridge door left open after the afternoon delivery; stock moved and the fridge recovered. Beef stock cooled too slowly; batch discarded.',
       'demo@culinarycore.local'
  from organizations o where o.name = 'Demo Kitchen'
on conflict do nothing;

-- Staff for the kiosk and the certificate chaser. The PINs are demo values
-- written straight to the hash, as set_kiosk_pin would (HR gives them).
insert into kiosk_pins (employee_id, org_id, pin_hash, set_by_email)
select e.id, e.org_id, extensions.crypt(p.pin, extensions.gen_salt('bf')), 'demo@culinarycore.local'
  from employees e
  join (values ('E-001', '1111'), ('E-002', '2222'), ('E-003', '3333')) p(num, pin) on p.num = e.employee_number
on conflict (employee_id) do nothing;

-- A new starter whose offer is not yet taken up: no PIN can be given yet.
insert into employees (org_id, employee_number, first_name, last_name, employment_status)
select o.id, 'E-NEW', 'New', 'Starter', 'OFFER' from organizations o where o.name = 'Demo Kitchen'
on conflict do nothing;

-- Certificates lapsing in 5, 25 and 80 days (the chaser warns at 90, 30, 7).
insert into employee_certifications (org_id, employee_id, kind, reference, expires_on)
select e.org_id, e.id, c.kind, 'DEMO-' || e.employee_number, current_date + c.days
  from employees e
  join (values ('E-004', 'FOOD_HYGIENE_L2', 5), ('E-005', 'FIRST_AID', 25), ('E-006', 'FIRE_WARDEN', 80)) c(num, kind, days)
    on c.num = e.employee_number;
commit;
