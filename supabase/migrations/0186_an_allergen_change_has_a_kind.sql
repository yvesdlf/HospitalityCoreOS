-- ---------------------------------------------------------------------------
-- ALG-006: the notification kind, on its own (0187 uses it)
-- ---------------------------------------------------------------------------
-- A value added to an enum cannot be used in the same transaction, and each
-- migration file runs as one. 0187 inserts a row naming this kind, so the
-- kind has to be committed first.
-- ---------------------------------------------------------------------------

alter type public.notification_kind add value if not exists 'ALLERGENS_CHANGED';
