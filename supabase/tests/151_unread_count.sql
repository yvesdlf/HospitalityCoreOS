-- ---------------------------------------------------------------------------
-- NOT-002: the unread count is the person's own (0221)
-- ---------------------------------------------------------------------------

begin;

select id as demo from organizations where name = 'Demo Kitchen' \gset

-- Nothing else in the venue may count: start from no unread notifications.
update notifications set read_at = now() where read_at is null;

insert into notifications (org_id, kind, subject) values
  (:'demo', 'PRICE_MOVED', 'T151 a price moved'),
  (:'demo', 'PRICE_MOVED', 'T151 another price moved'),
  (:'demo', 'REQUEST_UNANSWERED', 'T151 a request nobody answered');
insert into notifications (org_id, kind, subject, read_at) values
  (:'demo', 'PRICE_MOVED', 'T151 already read', now());
insert into notifications (org_id, kind, subject, audience_user_id) values
  (:'demo', 'PRICE_MOVED', 'T151 for the owner only', 'a0000000-0000-0000-0000-000000000001');

set local role authenticated;
select t.act_as('a0000000-0000-0000-0000-000000000002', 'chef@test.local');

select t.expect_value($$select public.my_unread_notifications()::text$$,
  'the chef counts the three unread meant for anyone, not the read one or the owner''s own', '3');

select t.expect_rows($$insert into notification_preferences (user_id, kind, enabled)
                        values ('a0000000-0000-0000-0000-000000000002', 'PRICE_MOVED', false)$$,
  'the chef mutes price moves', 1);
select t.expect_value($$select public.my_unread_notifications()::text$$,
  'and they stop counting', '1');
select t.expect_value($$select count(*)::text from notifications where subject like 'T151 a%price moved' and read_at is null$$,
  'but they are still in the inbox', '2');

select t.expect_rows($$insert into notification_preferences (user_id, enabled)
                        values ('a0000000-0000-0000-0000-000000000002', false)$$,
  'the chef mutes everything', 1);
select t.expect_value($$select public.my_unread_notifications()::text$$,
  'an escalated request still counts: the venue says it cannot wait', '1');

select t.act_as('a0000000-0000-0000-0000-000000000001', 'owner@test.local');
select t.expect_value($$select public.my_unread_notifications()::text$$,
  'the chef''s mutes are not the owner''s, who also counts their own', '4');

rollback;
