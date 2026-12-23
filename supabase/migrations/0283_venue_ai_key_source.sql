-- 0284 writes this value; an enum value cannot be used in the transaction that adds it.
alter type public.ai_key_source add value if not exists 'VENUE';
