-- 0275 raises CCP_ALERT notices. An enum value cannot be used in the
-- transaction that adds it, so it is added here, on its own.
alter type public.notification_kind add value if not exists 'CCP_ALERT';
