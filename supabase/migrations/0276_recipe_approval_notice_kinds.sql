-- 0277 raises these. An enum value cannot be used in the transaction that
-- adds it, so they are added here, on their own.
alter type public.notification_kind add value if not exists 'RECIPE_SUBMITTED';
alter type public.notification_kind add value if not exists 'RECIPE_DECIDED';
