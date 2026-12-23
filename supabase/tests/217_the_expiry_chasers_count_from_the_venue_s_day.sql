-- ---------------------------------------------------------------------------
-- 0304: the expiry chasers count days from the venue's own date, not the
-- scheduler's
-- ---------------------------------------------------------------------------
-- The venue is put at UTC+14 and the session at UTC-12, so the two dates are
-- always one or two days apart, whatever hour the suite runs. A warranty
-- ending seven of the venue's days away must get the 7-day notice. Counted
-- from the session's date it is eight or nine days away and gets the 30-day
-- one, a day late for the venue.
-- ---------------------------------------------------------------------------

begin;
select id as demo from organizations where name = 'Demo Kitchen' \gset
update organizations set timezone = 'Pacific/Kiritimati' where id = :'demo';
set local timezone = 'Etc/GMT+12';
update assets set warranty_until = venue_today(:'demo') + 7 where code = 'T-CH' and org_id = :'demo';

select t.expect_value($$select (venue_today((select id from organizations where name = 'Demo Kitchen')) - current_date between 1 and 2)::text$$,
  'the venue''s day is ahead of the scheduler''s', 'true');
select chase_expiries();
select t.expect_value($$select min(s.threshold)::text from expiry_alerts_sent s join assets a on a.id = s.subject_id
   where a.code = 'T-CH' and s.subject_type = 'asset_warranty'$$,
  'a warranty seven of the venue''s days away gets the 7-day notice', '7');
select t.expect_value($$select (count(*) > 0)::text from notifications n
   where n.org_id = (select id from organizations where name = 'Demo Kitchen') and n.subject like 'Warranty on % ends in 7 days'$$,
  'and the notice says seven days', 'true');

rollback;
