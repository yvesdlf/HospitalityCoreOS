-- HSK-013: an item of lost property is an attachment parent. Its own file,
-- because a new enum value cannot be used in the transaction that adds it
-- (as 0218, 0222, 0249).
alter type public.attachment_parent add value if not exists 'LOST_PROPERTY';
