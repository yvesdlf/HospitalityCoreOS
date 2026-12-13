-- ---------------------------------------------------------------------------
-- AST-004: the notification kind, on its own (0196 uses it)
-- ---------------------------------------------------------------------------
alter type public.notification_kind add value if not exists 'DOCUMENT_EXPIRING';
