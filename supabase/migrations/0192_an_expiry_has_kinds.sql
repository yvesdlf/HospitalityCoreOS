-- ---------------------------------------------------------------------------
-- AST-006: the notification kinds, on their own (0193 uses them)
-- ---------------------------------------------------------------------------
-- A new enum value cannot be used in the transaction that adds it.
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'WARRANTY_EXPIRING';
alter type public.notification_kind add value if not exists 'CONTRACT_EXPIRING';
