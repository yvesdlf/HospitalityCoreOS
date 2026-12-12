-- ---------------------------------------------------------------------------
-- HAC-004: a HACCP record is countersigned by somebody else, once
-- ---------------------------------------------------------------------------
-- The countersignature is what makes a failed check and its corrective
-- action stand up to an inspection: a second person read it and agreed. Until
-- now it was a column the client filled in. Tried as chef@ (121, watched
-- failing first): a failed check recorded as "someone@else" and verified as
-- the owner in the same insert; then the recorder countersigning it
-- themselves; then the reading changed to a pass after the fact. All seven
-- went through.
--
-- The rules, from AGENTS.md §4 and §5 and the HACCP spec's acceptance
-- ("verifier differs from recorder"):
--   - who recorded it, and who verified it and when, are the signed-in
--     person and the clock, never what the client sends;
--   - nobody verifies a record they recorded;
--   - a record is verified once, and a verified record is closed;
--   - what was read (the form, the date, the values, whether it breached,
--     who recorded it and when) is never changed. What was done about it
--     (corrective action, breach detail) may be added to until it is
--     verified, because the person who rewashed the glasses at 3 often
--     writes it up at 6.
--
-- Writes with no signed-in person (migrations, the service role) are left
-- alone: 0072 re-filed every record under its department that way, and the
-- breach trigger links its request the same way.
-- ---------------------------------------------------------------------------

create or replace function public.haccp_record_is_a_record()
returns trigger
language plpgsql
security definer
set search_path to ''
as $$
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

revoke all on function public.haccp_record_is_a_record() from public, anon, authenticated;

-- "aa" so it runs before the breach triggers: they judge the values this
-- has already refused to let change.
create trigger haccp_records_aa_is_a_record
  before insert or update on public.haccp_records
  for each row execute function public.haccp_record_is_a_record();
