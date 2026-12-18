-- ---------------------------------------------------------------------------
-- NOT-005, part 1: a checklist run is something a photograph can attach to
-- ---------------------------------------------------------------------------
-- Alone because a new enum value cannot be used in the transaction that adds
-- it, and 0223 uses it.
-- ---------------------------------------------------------------------------
alter type public.attachment_parent add value if not exists 'CHECKLIST_RUN';
