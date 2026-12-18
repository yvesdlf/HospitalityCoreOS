-- ---------------------------------------------------------------------------
-- An approved count is reopened by the executive chef, and a posted count
-- cannot be walked back and posted twice
-- ---------------------------------------------------------------------------
-- Found while moving counts to yves's standing rule (no record locked for
-- good, changes with the executive chef's permission, dated):
--
--   Defect. enforce_stocktake_decision (0091) checked the way into APPROVED
--   and POSTED, but not the way out. Anybody with Inventory write could set
--   a POSTED count back to COUNTING, submit it, have it approved and post it
--   again, and post_stocktake would write every difference into the stock
--   ledger a second time. An APPROVED count could likewise be set back
--   without a word, after a second person had signed it off.
--
-- Now:
--   POSTED and CANCELLED are final. A posted count's differences are stock
--   movements, and a wrong one is corrected there (0263), with the executive
--   chef and a reason.
--
--   APPROVED moves on to POSTED as before, or back to COUNTING only through
--   reopen_stocktake(count, reason). That needs Inventory write,
--   kitchen_approver_ok and a reason, and writes stocktake_reopenings (who,
--   when, why, and who had approved it) before it moves the count. The
--   approval and submission stamps are cleared, so the count is submitted and
--   approved again, by two people, as the first time.
--
-- enforce_stocktake_decision is 0091's body with the exits guarded first.
-- Tests 33, 155 and 156 guard the rest, and 186 the new part.
--
-- Data model change (stocktake_reopenings): awaiting yves's sign-off.
-- ---------------------------------------------------------------------------

create table if not exists public.stocktake_reopenings (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  stocktake_id uuid not null references public.stocktakes(id) on delete cascade,
  was_approved_by_email text,
  was_approved_at timestamptz,
  reason text not null check (btrim(reason) <> ''),
  reopened_by uuid,
  reopened_by_email text,
  reopened_at timestamptz not null default clock_timestamp()
);
alter table public.stocktake_reopenings enable row level security;
create policy stocktake_reopenings_read on public.stocktake_reopenings for select to authenticated
  using (public.can_read_section('INVENTORY', org_id));
grant select on public.stocktake_reopenings to authenticated;
insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('stocktake_reopenings', 'INVENTORY', null)
on conflict (table_name) do nothing;

create or replace function public.reopen_stocktake(p_stocktake uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  r uuid;
begin
  select id, org_id, status, approved_by_email, approved_at into s from public.stocktakes where id = p_stocktake;
  if s.id is null or not public.can_read_section('INVENTORY', s.org_id) then
    raise exception 'there is no such count' using errcode = 'P0002';
  end if;
  if not public.can_write_section('INVENTORY', s.org_id) then
    raise exception 'permission denied: no write access to Inventory' using errcode = '42501';
  end if;
  if not public.kitchen_approver_ok(s.org_id) then
    raise exception 'only the executive chef (the kitchen''s approver) or their deputy can reopen an approved count'
      using errcode = '42501';
  end if;
  if s.status = 'POSTED' then
    raise exception 'a posted count is final; correct its stock movements instead' using errcode = '23514';
  end if;
  if s.status <> 'APPROVED' then
    raise exception 'only an approved count is reopened; this one can be edited as it is' using errcode = '22023';
  end if;
  if coalesce(btrim(p_reason), '') = '' then
    raise exception 'say why the count is being reopened' using errcode = '22023';
  end if;
  insert into public.stocktake_reopenings (org_id, stocktake_id, was_approved_by_email, was_approved_at, reason, reopened_by, reopened_by_email)
  values (s.org_id, s.id, s.approved_by_email, s.approved_at, btrim(p_reason), auth.uid(),
          nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''))
  returning id into r;
  perform set_config('hcos.stocktake_reopening', r::text, true);
  update public.stocktakes set status = 'COUNTING' where id = s.id;
  perform set_config('hcos.stocktake_reopening', '', true);
end;
$$;
revoke all on function public.reopen_stocktake(uuid, text) from public, anon;
grant execute on function public.reopen_stocktake(uuid, text) to authenticated;

create or replace function public.enforce_stocktake_decision()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  caller text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- The exits (0265). A posted or cancelled count is final; an approved one
  -- goes on to POSTED, or back to COUNTING through reopen_stocktake only.
  if old.status in ('POSTED', 'CANCELLED') then
    raise exception 'this count is % and final; a wrong figure is corrected in its stock movements', lower(old.status::text)
      using errcode = '23514';
  end if;
  if old.status = 'APPROVED' and new.status <> 'POSTED' then
    if new.status = 'COUNTING' and exists (
         select 1 from public.stocktake_reopenings r
          where r.id::text = coalesce(current_setting('hcos.stocktake_reopening', true), '')
            and r.stocktake_id = old.id) then
      new.submitted_by_email := null;
      new.submitted_at := null;
      new.approved_by_email := null;
      new.approved_at := null;
      return new;
    end if;
    raise exception 'an approved count is reopened by the executive chef, with a reason'
      using errcode = '42501', hint = 'Use Reopen on the count.';
  end if;

  if new.status = 'SUBMITTED' then
    if caller <> '' then
      new.submitted_by_email := auth.jwt() ->> 'email';
    end if;
    new.submitted_at := now();
    return new;
  end if;

  if new.status = 'APPROVED' then
    if old.status <> 'SUBMITTED' then
      raise exception 'a count is approved after it is submitted, not before'
        using hint = 'Submit the count first.';
    end if;
    -- Segregation of duties. Matched on the address because that is what the
    -- submitter is recorded by.
    if caller <> '' and lower(coalesce(old.submitted_by_email, '')) = caller then
      raise exception 'the person who counted this cannot approve it'
        using hint = 'Segregation of duties: ask someone else to approve.';
    end if;
    if caller <> '' then
      new.approved_by_email := auth.jwt() ->> 'email';
    end if;
    new.approved_at := now();
    return new;
  end if;

  if new.status = 'POSTED' and old.status <> 'APPROVED' then
    raise exception 'a count is posted after it is approved'
      using hint = 'It has to be approved first.';
  end if;

  return new;
end;
$$;
