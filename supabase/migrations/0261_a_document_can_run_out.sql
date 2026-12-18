-- DOC-001/002: notices for documents on suppliers and on the catalogue, each
-- filed under the section that holds the record (0262). Enum values need a
-- migration of their own before anything can use them.
alter type public.notification_kind add value if not exists 'SUPPLIER_DOCUMENT_EXPIRING';
alter type public.notification_kind add value if not exists 'CATALOGUE_DOCUMENT_EXPIRING';
