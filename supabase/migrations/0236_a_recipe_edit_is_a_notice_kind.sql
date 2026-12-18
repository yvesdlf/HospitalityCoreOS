-- AUD-006: a kind of notice for "somebody else changed your recipe". Its own
-- file because a new enum value cannot be used in the transaction that adds it.
alter type public.notification_kind add value if not exists 'RECIPE_EDITED';
