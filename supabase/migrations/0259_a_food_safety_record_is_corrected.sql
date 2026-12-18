-- ---------------------------------------------------------------------------
-- A food-safety record is corrected by the executive chef, and the old
-- reading is kept
-- ---------------------------------------------------------------------------
-- yves's standing rule (DECISIONS 2026-12-15): no record is locked for good.
-- It can be changed with the executive chef's permission, and the change is
-- dated. Until now a HACCP reading could not be changed at all (0184): a
-- wrong one was answered by recording a new check, and a verified one was
-- closed. Recording a new check still works and is still the first answer.
-- A mistyped reading can now also be corrected:
--
--   correct_haccp_record(record, values, corrective_action, reason) is the
--   only way. It needs Hygiene write, kitchen_approver_ok (the executive chef
--   or deputy, ADMIN/OWNER where nobody is named) and a reason. It first writes
--   haccp_record_changes, keeping the old and new readings, the old corrective
--   action, whether it was a breach, who had verified it, who changed it, when
--   and why. Then it updates the record.
--
--   haccp_record_is_a_record (0184) lets the update through only when that
--   change row exists for this record with these new values, named by the
--   transaction-local hcos.haccp_change. What was checked, when and by whom
--   stays as it was. Its body is 0184's with that one branch added.
--
--   A corrected record loses its countersignature. Somebody other than the
--   person who recorded it must verify it again, because a verification was
--   of the old reading. The breach is decided again from the new reading
--   (decide_haccp_breach). A request or notice already raised stays. It
--   happened.
--
-- 852/2004 Art 5 requires records kept to show the system works; a record
-- quietly overwritten would not. The change ledger is what keeps it honest.
--
-- Data model change (haccp_record_changes): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.haccp_record_changes (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  record_id uuid not null references public.haccp_records(id) on delete cascade,
  old_values jsonb,
  new_values jsonb,
  old_corrective_action text,
  new_corrective_action text,
  was_breach boolean not null,
  was_verified_by_email text,
  reason text not null check (btrim(reason) <> ''),
  changed_by uuid,
  changed_by_email text,
  changed_at timestamptz not null default clock_timestamp()
);
create index if not exists haccp_record_changes_record on public.haccp_record_changes (record_id, changed_at);
alter table public.haccp_record_changes enable row level security;
create policy haccp_record_changes_read on public.haccp_record_changes for select to authenticated
  using (public.can_read_section('HYGIENE', org_id));
grant select on public.haccp_record_changes to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('haccp_record_changes', 'HYGIENE', null)
on conflict (table_name) do nothing;

create or replace function public.correct_haccp_record(
  p_record uuid, p_values jsonb, p_corrective_action text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  change uuid;
begin
  select id, org_id, values, corrective_action, breach, verified_by_email into r
    from public.haccp_records where id = p_record;
  if r.id is null or not public.can_read_section('HYGIENE', r.org_id) then
    raise exception 'there is no such record' using errcode = 'P0002';
  end if;
  if not public.can_write_section('HYGIENE', r.org_id) then
    raise exception 'permission denied: no write access to Hygiene' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(r.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can correct a food-safety record'
      using errcode = '42501',
            hint = 'Anybody can record a new check instead. The kitchen''s approver is set in Administration, under departments.';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the record is being corrected' using errcode = '22023';
  end if;
  if p_values is null or jsonb_typeof(p_values) <> 'object' then
    raise exception 'a corrected record still has its readings' using errcode = '22023';
  end if;

  insert into public.haccp_record_changes
    (org_id, record_id, old_values, new_values, old_corrective_action, new_corrective_action,
     was_breach, was_verified_by_email, reason, changed_by, changed_by_email)
  values (r.org_id, r.id, r.values, p_values, r.corrective_action, nullif(btrim(p_corrective_action), ''),
          coalesce(r.breach, false), r.verified_by_email, btrim(p_reason), auth.uid(),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''))
  returning id into change;

  perform set_config('hcos.haccp_change', change::text, true);
  -- breach is set false here and decided again from the new reading by
  -- decide_haccp_breach, which only ever sets it.
  update public.haccp_records
     set values = p_values, corrective_action = nullif(btrim(p_corrective_action), ''), breach = false
   where id = r.id;
  perform set_config('hcos.haccp_change', '', true);
end;
$$;
revoke all on function public.correct_haccp_record(uuid, jsonb, text, text) from public, anon;
grant execute on function public.correct_haccp_record(uuid, jsonb, text, text) to authenticated;

create or replace function public.haccp_record_is_a_record()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  caller text := lower(nullif(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    new.completed_by_email := coalesce(caller, new.completed_by_email);
    new.completed_at := now();
    -- Recorded and countersigned in one breath is not countersigned.
    new.verified_by_email := null;
    new.verified_at := null;
    return new;
  end if;

  -- A correction by the executive chef (correct_haccp_record, 0259): the
  -- reading and corrective action change, what was checked, when and by whom
  -- do not, and the countersignature goes because it was of the old reading.
  if exists (select 1 from public.haccp_record_changes c
              where c.id::text = coalesce(current_setting('hcos.haccp_change', true), '')
                and c.record_id = old.id and c.new_values = new.values) then
    new.form_id := old.form_id;
    new.covers_date := old.covers_date;
    new.shift := old.shift;
    new.location := old.location;
    new.completed_by_email := old.completed_by_email;
    new.completed_at := old.completed_at;
    new.source := old.source;
    new.goods_receipt_id := old.goods_receipt_id;
    new.verified_by_email := null;
    new.verified_at := null;
    return new;
  end if;

  if old.verified_at is not null then
    raise exception 'This record was verified by % on %; it is closed.',
      old.verified_by_email, old.verified_at::date
      using errcode = 'check_violation';
  end if;

  if (new.form_id, new.covers_date, new.shift, new.location, new.values, new.breach,
      new.completed_by_email, new.completed_at, new.source, new.goods_receipt_id)
     is distinct from
     (old.form_id, old.covers_date, old.shift, old.location, old.values, old.breach,
      old.completed_by_email, old.completed_at, old.source, old.goods_receipt_id) then
    raise exception 'What was read, when and by whom cannot be changed. Record a new check if it was wrong.'
      using errcode = 'check_violation';
  end if;

  if new.verified_at is not null or new.verified_by_email is not null then
    if caller is null then
      raise exception 'A record is verified by a signed-in person.' using errcode = 'insufficient_privilege';
    end if;
    if caller = lower(coalesce(old.completed_by_email, '')) then
      raise exception 'Nobody verifies their own record: somebody other than % must countersign it.',
        old.completed_by_email
        using errcode = 'insufficient_privilege';
    end if;
    new.verified_by_email := caller;
    new.verified_at := now();
  end if;
  return new;
end $$;
