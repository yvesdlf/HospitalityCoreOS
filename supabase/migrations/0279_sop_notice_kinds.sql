-- 0280 raises these; an enum value cannot be used in the transaction that adds it.
alter type public.notification_kind add value if not exists 'SOP_SUBMITTED';
alter type public.notification_kind add value if not exists 'SOP_DECIDED';
