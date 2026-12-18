-- ---------------------------------------------------------------------------
-- PPL-004: a kiosk punch identified by PIN (0270)
-- ---------------------------------------------------------------------------
--   chef@    People write: signs the kiosk in
--   staff@   T-5, no section access: cannot set a PIN, even their own
--   nobody@  nothing
-- ---------------------------------------------------------------------------
begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as t5 from employees where org_id = :'demo' and employee_number = 'T-5' \gset
select id as t1 from employees where org_id = :'demo' and employee_number = 'T-1' \gset
delete from time_entries where employee_id = :'t5';
delete from venue_geofences where org_id = :'demo';
set local role authenticated;

select '── the PIN ───────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$select set_kiosk_pin(%L, '4821')$$, :'t5'), 'a person does not set their own PIN; HR gives it', 'given by HR');
select t.expect_refused(format($$select set_kiosk_pin(%L, '1111')$$, :'t1'), 'nor a colleague''s', 'given by HR');
select t.expect_refused($$select pin_hash from kiosk_pins$$, 'nobody reads the hashes', 'permission denied');
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_ok(format($$select set_kiosk_pin(%L, '4821')$$, :'t5'), 'HR (People write) gives an onboarded person their PIN');
select t.expect_refused(format($$select set_kiosk_pin(%L, '12a4')$$, :'t5'), 'a PIN is digits', '4 to 6 digits');
reset role;
update employees set employment_status = 'OFFER' where id = :'t1';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused(format($$select set_kiosk_pin(%L, '5555')$$, :'t1'), 'not before onboarding is done', 'once onboarding is done');
reset role;
update employees set employment_status = 'ACTIVE' where id = :'t1';
set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_refused($$select pin_hash from kiosk_pins$$, 'nor a manager', 'permission denied');
select t.expect_value(format($$select has_pin::text from kiosk_pin_status(%L) where employee_id = %L$$, :'demo', :'t5'),
  'a manager can see who has one', 'true');

select '── punching ──────────────────────────────────────────────────────';
select t.expect_value(format($$select (r->>'ok') || ' ' || (r->>'action') from kiosk_punch(%L, 't-5', '4821') r$$, :'demo'),
  'the right number and PIN clock the person in', 'true IN');
select t.expect_value(format($$select source || ' ' || recorded_by_email from time_entries where employee_id = %L$$, :'t5'),
  'recorded as a kiosk punch, under the session that signed the kiosk in', 'KIOSK chef@test.local');
select t.expect_value(format($$select (r->>'action') from kiosk_punch(%L, 'T-5', '4821') r$$, :'demo'),
  'the next punch clocks them out', 'OUT');
select t.expect_value(format($$select (clock_out_at is not null)::text from time_entries where employee_id = %L$$, :'t5'),
  'and the punch is closed', 'true');

select '── wrong guesses ─────────────────────────────────────────────────';
select t.expect_value(format($$select (r->>'ok') || ': ' || (r->>'reason') from kiosk_punch(%L, 'T-5', '0000') r$$, :'demo'),
  'a wrong PIN punches nothing', 'false: That employee number and PIN do not match');
select t.expect_value(format($$select r->>'reason' from kiosk_punch(%L, 'T-999', '4821') r$$, :'demo'),
  'and a number that does not exist gets the same answer', 'That employee number and PIN do not match');
select count(*) from (select kiosk_punch(:'demo', 'T-5', '0000') from generate_series(1, 4)) x;
select t.expect_value(format($$select left(r->>'reason', 20) from kiosk_punch(%L, 'T-5', '4821') r$$, :'demo'),
  'five wrong PINs lock that person out, even with the right one', 'Too many wrong PINs.');
select t.expect_ok(format($$select set_kiosk_pin(%L, '7310')$$, :'t5'), 'a manager resets the PIN');
select t.expect_value(format($$select r->>'ok' from kiosk_punch(%L, 'T-5', '7310') r$$, :'demo'),
  'which lifts the lockout', 'true');

select '── who may run a kiosk ───────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000003', 'nobody@test.local');
select t.expect_refused(format($$select kiosk_punch(%L, 'T-5', '7310')$$, :'demo'),
  'a session without People write cannot be a kiosk', 'People write');

select '── the photo ─────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows(format($$insert into kiosk_settings (org_id, require_photo, photo_keep_days) values (%L, true, 30)$$, :'demo'),
  'the venue turns photos on', 1);
select t.expect_value(format($$select left(r->>'reason', 31) from kiosk_punch(%L, 'T-5', '7310') r$$, :'demo'),
  'a punch without one is refused', 'This kiosk takes a photo with e');
select t.expect_refused(format($$select kiosk_punch(%L, 'T-5', '7310', 'b0000000-0000-4000-8000-000000000999/x.jpg')$$, :'demo'),
  'a photo from another venue''s folder is refused', 'this venue''s folder');
select t.expect_value(format($$select r->>'action' from kiosk_punch(%L, 'T-5', '7310', %L || '/k1.jpg') r$$, :'demo', :'demo'),
  'with a photo it punches', 'OUT');
select t.expect_value($$select count(*)::text from kiosk_punch_photos where path like '%/k1.jpg'$$,
  'and the photo is filed against the punch', '1');

reset role;
update kiosk_punch_photos set taken_at = now() - interval '31 days' where path like '%/k1.jpg';
select t.expect_value($$select public.sweep_kiosk_photos()::text$$, 'a photo past its keep period is swept', '1');
select t.expect_value($$select count(*)::text from storage_deletions where bucket = 'kiosk-photos' and path like '%/k1.jpg'$$,
  'queued for deletion from storage, the punch kept', '1');
rollback;
