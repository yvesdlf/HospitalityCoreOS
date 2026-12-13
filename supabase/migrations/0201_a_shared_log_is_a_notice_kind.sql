-- ---------------------------------------------------------------------------
-- LOG-007: the notification kind, on its own (0202 uses it)
-- ---------------------------------------------------------------------------
-- A value added to an enum cannot be used in the transaction that adds it,
-- and 0202 inserts a registry row naming this one.
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'DAILY_LOG_SHARED';
