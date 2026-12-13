-- ---------------------------------------------------------------------------
-- HAC-006: the notification kinds, on their own (0189 uses them)
-- ---------------------------------------------------------------------------
-- A value added to an enum cannot be used in the transaction that adds it,
-- and each migration file is one transaction.
--
--   HACCP_CRITICAL  a critical breach: always delivered, through quiet hours
--                   and preferences (0105), to the managers
--   HACCP_BREACH    any other breach a venue routes to somebody
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'HACCP_CRITICAL';
alter type public.notification_kind add value if not exists 'HACCP_BREACH';
