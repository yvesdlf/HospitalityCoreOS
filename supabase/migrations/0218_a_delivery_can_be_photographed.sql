-- ---------------------------------------------------------------------------
-- PUR-003, part 1: a delivery is something a photograph can be attached to
-- ---------------------------------------------------------------------------
-- On its own because a new enum value cannot be used in the transaction that
-- adds it, and 0219 uses it.
-- ---------------------------------------------------------------------------
alter type public.attachment_parent add value if not exists 'GOODS_RECEIPT';
