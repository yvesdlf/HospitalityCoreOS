-- ---------------------------------------------------------------------------
-- INC-001: pre-shift briefings (0252)
-- ---------------------------------------------------------------------------
--   chef@   Handover write
--   staff@  employee T-5 at the first outlet, no section access at all
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
select id as unit from business_units where org_id = :'demo' order by code limit 1 \gset
select id as unit2 from business_units where org_id = :'demo' order by code offset 1 limit 1 \gset
update employees set business_unit_id = :'unit' where employee_number = 'T-5' and org_id = :'demo';
insert into organizations (id, name, slug) values ('b0000000-0000-4000-8000-000000175900', 'T-Other 175', 't-other-175');
insert into business_units (id, org_id, code, name)
values ('b0000000-0000-4000-8000-000000175901', 'b0000000-0000-4000-8000-000000175900', 'T175', 'Their outlet');
insert into briefings (org_id, on_date, notes) values ('b0000000-0000-4000-8000-000000175900', current_date, 'T-175 Their own briefing');

set local role authenticated;

select '── writing one ───────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');
select t.expect_rows(format($$insert into briefings (org_id, business_unit_id, on_date, service, specials, off_menu, guests) values
    (%L, null, current_date, 'Dinner', 'T-175 Sea bass with brown shrimp', 'Lamb shoulder', 'Table 4: nut allergy'),
    (%L, %L, current_date, '', 'T-175 Outlet one special', null, null),
    (%L, %L, current_date, '', 'T-175 Outlet two special', null, null)$$, :'demo', :'demo', :'unit', :'demo', :'unit2'),
  'a briefing for the venue''s dinner and one for each outlet', 3);
select t.expect_value($$select written_by_email from briefings where specials = 'T-175 Sea bass with brown shrimp'$$,
  'signed by whoever wrote it, from the session', 'chef@test.local');
select t.expect_refused(format($$insert into briefings (org_id, on_date, service, specials) values (%L, current_date, ' dinner ', 'Again')$$, :'demo'),
  'one per outlet, day and service, whatever the spacing or case', 'briefings_one_per_service');
select t.expect_refused(format($$insert into briefings (org_id, on_date, service, notes) values (%L, current_date, 'Lunch', '  ')$$, :'demo'),
  'a briefing that says nothing is not a briefing', 'briefings_says_something');
select t.expect_refused(format($$insert into briefings (org_id, business_unit_id, on_date, notes) values (%L, 'b0000000-0000-4000-8000-000000175901', current_date, 'x')$$, :'demo'),
  'nor one for another venue''s outlet', 'another organisation');

select '── reading it ────────────────────────────────────────────────────';
select t.act_as('a0000000-0000-0000-0000-000000000004', 'staff@test.local');
select t.expect_refused(format($$insert into briefings (org_id, on_date, service, notes) values (%L, current_date, 'Breakfast', 'x')$$, :'demo'),
  'somebody without Handover write cannot write one', 'Handover');
select t.expect_value($$select count(*)::text from briefings where specials like 'T-175%'$$,
  'but every member of the venue reads them', '3');
select t.expect_value($$select string_agg(title || ': ' || detail, ' | ' order by title, detail) from my_day((select id from organizations where name = 'Demo Kitchen'))
   where kind = 'BRIEFING' and detail like '%T-175%'$$,
  'and My day shows the venue''s and their own outlet''s, not the other outlet''s',
  'Briefing: Specials: T-175 Outlet one special | Briefing · Dinner: Specials: T-175 Sea bass with brown shrimp · Off: Lamb shoulder · Guests: Table 4: nut allergy');
select t.expect_value($$select count(*)::text from my_day('b0000000-0000-4000-8000-000000175900') where kind = 'BRIEFING'$$,
  'another venue''s briefings are not theirs to read', '0');

rollback;
