-- ---------------------------------------------------------------------------
-- HSK-003: the notice kinds for rooms given to and taken from an attendant
-- ---------------------------------------------------------------------------
-- On their own, because a new enum value cannot be used in the transaction
-- that adds it, and 0295 registers and uses them.
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'ROOMS_ASSIGNED';
alter type public.notification_kind add value if not exists 'ROOMS_WITHDRAWN';
