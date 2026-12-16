-- INC-002: a notice that somebody mentioned you in a comment. One kind per
-- section the record lives in, so the notice is only readable by somebody
-- who may read that section (notifications_read checks the kind's section),
-- and a mention on an injury reaches nobody without People.
-- Its own file because a new enum value cannot be used in the transaction
-- that adds it.
alter type public.notification_kind add value if not exists 'MENTIONED_RECIPE';
alter type public.notification_kind add value if not exists 'MENTIONED_ORDER';
alter type public.notification_kind add value if not exists 'MENTIONED_INCIDENT';
alter type public.notification_kind add value if not exists 'MENTIONED_HEALTH';
