-- 0231 added production_yields with a PRODUCTION read policy and never put
-- it in the register test 25 iterates, which is how that test found it: a
-- guarded table missing from section_read_rules is unchecked by every
-- read-rule control that walks the register.
insert into public.section_read_rules (table_name, section_code, shared_because)
values ('production_yields', 'PRODUCTION', null)
on conflict (table_name) do nothing;
