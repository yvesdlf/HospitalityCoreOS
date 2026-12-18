-- INC-003: an incident is an attachment parent. Its own file because a new
-- enum value cannot be used in the transaction that adds it (as 0218, 0222).
alter type public.attachment_parent add value if not exists 'INCIDENT';
