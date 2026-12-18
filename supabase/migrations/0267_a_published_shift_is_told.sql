-- PPL-002: the person is told when a shift of theirs is published or taken
-- away (0268). The enum value needs a migration of its own before anything
-- can use it.
alter type public.notification_kind add value if not exists 'SHIFT_PUBLISHED';
alter type public.notification_kind add value if not exists 'SHIFT_WITHDRAWN';
