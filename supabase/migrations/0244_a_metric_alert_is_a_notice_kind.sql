-- INS-007: a notice that a venue metric crossed a threshold somebody set.
-- Its own file because a new enum value cannot be used in the transaction
-- that adds it.
alter type public.notification_kind add value if not exists 'METRIC_ALERT';
