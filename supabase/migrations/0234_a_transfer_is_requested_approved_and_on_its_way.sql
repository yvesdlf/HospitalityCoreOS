-- ---------------------------------------------------------------------------
-- INV-005: a transfer is asked for, approved, sent, and received
-- ---------------------------------------------------------------------------
-- 0096 moves stock between places in one step, for the cellar to the bar on
-- the same floor. Between sites there is a request, somebody who agrees to
-- it, a van, and a person at the other end who counts what arrived. Each of
-- those is a state, and stock that has left one place and not reached the
-- other is in neither: it is "on its way", and the books say so.
--
--   REQUESTED → APPROVED → IN_TRANSIT → RECEIVED
--        ↘ REJECTED   ↘ CANCELLED (before it leaves)
--
-- Sending writes the TRANSFER out of the source; receiving writes the
-- TRANSFER into the destination, of what actually arrived. A short delivery
-- leaves the pair summing to the shortfall, which is the loss, and the
-- receiver has to say why.
--
-- Nobody approves their own request (AGENTS.md 5). Every step is dated and
-- kept in stock_transfer_events, written by the database. The quantity can
-- be changed until it is sent; after that it is what the movement says, and
-- a change is a new transfer, per yves's rule (2026-12-15) that changes are
-- allowed but dated: each one is an event with the old and new figure.
-- ---------------------------------------------------------------------------

create type public.stock_transfer_status as enum
  ('REQUESTED', 'APPROVED', 'REJECTED', 'IN_TRANSIT', 'RECEIVED', 'CANCELLED');

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  from_location_id uuid not null references public.locations(id) on delete restrict,
  to_location_id uuid not null references public.locations(id) on delete restrict,
  quantity numeric(18,5) not null check (quantity > 0),
  unit text not null,
  received_qty numeric(18,5) check (received_qty >= 0),
  status public.stock_transfer_status not null default 'REQUESTED',
  note text,
  requested_by uuid,
  requested_by_email text,
  requested_at timestamptz not null default now(),
  decided_by_email text,
  decided_at timestamptz,
  sent_by_email text,
  sent_at timestamptz,
  received_by_email text,
  received_at timestamptz,
  check (from_location_id <> to_location_id)
);
create index stock_transfers_open on public.stock_transfers (org_id, status) where status in ('REQUESTED', 'APPROVED', 'IN_TRANSIT');

create table public.stock_transfer_events (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  transfer_id uuid not null references public.stock_transfers(id) on delete cascade,
  from_status text,
  to_status text not null,
  old_qty numeric(18,5),
  new_qty numeric(18,5),
  note text,
  actor_email text,
  at timestamptz not null default now(),
  -- Two steps in one transaction share now(); the order they happened in is this.
  seq bigint generated always as identity
);

alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_events enable row level security;
create policy stock_transfers_read on public.stock_transfers for select to authenticated
  using (public.can_read_section('INVENTORY', org_id));
create policy stock_transfer_events_read on public.stock_transfer_events for select to authenticated
  using (public.can_read_section('INVENTORY', org_id));
-- Read only: every change goes through the functions below.
grant select on public.stock_transfers, public.stock_transfer_events to authenticated;

insert into public.section_read_rules (table_name, section_code, shared_because) values
  ('stock_transfers', 'INVENTORY', null),
  ('stock_transfer_events', 'INVENTORY', null)
on conflict (table_name) do nothing;

-- The history is the database's, whoever changes a row.
create or replace function public.log_stock_transfer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.stock_transfer_events (org_id, transfer_id, from_status, to_status, new_qty, note, actor_email)
    values (new.org_id, new.id, null, new.status::text, new.quantity, new.note, auth.jwt() ->> 'email');
  elsif new.status is distinct from old.status or new.quantity is distinct from old.quantity then
    insert into public.stock_transfer_events (org_id, transfer_id, from_status, to_status, old_qty, new_qty, note, actor_email)
    values (new.org_id, new.id, old.status::text, new.status::text,
            case when new.quantity is distinct from old.quantity then old.quantity end,
            case when new.status = 'RECEIVED' then new.received_qty
                 when new.quantity is distinct from old.quantity then new.quantity end,
            nullif(current_setting('hcos.transfer_note', true), ''),
            coalesce(auth.jwt() ->> 'email', current_user));
  end if;
  return new;
end;
$$;
create trigger stock_transfers_log after insert or update on public.stock_transfers
  for each row execute function public.log_stock_transfer();

create or replace function public.stock_transfer_ready(p_id uuid, p_from public.stock_transfer_status[])
returns public.stock_transfers
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers;
begin
  select * into t from public.stock_transfers where id = p_id for update;
  if t.id is null then
    raise exception 'no such transfer' using errcode = 'P0002';
  end if;
  if not public.can_write_section('INVENTORY', t.org_id) then
    raise exception 'permission denied: no write access to Inventory' using errcode = '42501';
  end if;
  if not (t.status = any (p_from)) then
    raise exception 'that transfer is %, so it cannot be moved on from there', lower(t.status::text)
      using errcode = '22023';
  end if;
  return t;
end;
$$;
revoke all on function public.stock_transfer_ready(uuid, public.stock_transfer_status[]) from public, anon, authenticated;

create or replace function public.request_stock_transfer(
  p_product uuid, p_from uuid, p_to uuid, p_quantity numeric, p_unit text, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  org uuid;
  new_id uuid;
begin
  select p.org_id into org from public.products p where p.id = p_product;
  if org is null or not public.can_read_section('INVENTORY', org) then
    raise exception 'no such product' using errcode = 'P0002';
  end if;
  if not public.can_write_section('INVENTORY', org) then
    raise exception 'permission denied: no write access to Inventory' using errcode = '42501';
  end if;
  if not exists (select 1 from public.locations l where l.id = p_from and l.org_id = org)
     or not exists (select 1 from public.locations l where l.id = p_to and l.org_id = org) then
    raise exception 'both places have to be this venue''s' using errcode = '22023';
  end if;
  if p_from = p_to then
    raise exception 'that is the same place' using errcode = '22023';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'a transfer moves a positive quantity' using errcode = '22023';
  end if;
  -- A transfer relocates, it does not convert: it moves stock in the unit the
  -- place already holds it in, or the two legs would not add up.
  if exists (select 1 from public.stock_movements m
              where m.product_id = p_product and m.location_id = p_from and m.unit is distinct from p_unit) then
    raise exception 'that place holds it in %, not %', (select m.unit from public.stock_movements m
      where m.product_id = p_product and m.location_id = p_from and m.unit is distinct from p_unit limit 1), p_unit
      using errcode = '22023';
  end if;
  insert into public.stock_transfers (org_id, product_id, from_location_id, to_location_id, quantity, unit, note,
                                      requested_by, requested_by_email)
  values (org, p_product, p_from, p_to, p_quantity, p_unit, nullif(trim(p_note), ''),
          auth.uid(), auth.jwt() ->> 'email')
  returning id into new_id;
  return new_id;
end;
$$;

-- Changing the amount before it leaves. Dated as an event like any step.
create or replace function public.change_stock_transfer_qty(p_id uuid, p_quantity numeric, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers := public.stock_transfer_ready(p_id, array['REQUESTED', 'APPROVED']::public.stock_transfer_status[]);
begin
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'a transfer moves a positive quantity' using errcode = '22023';
  end if;
  if coalesce(trim(p_reason), '') = '' then
    raise exception 'say why the amount is changing' using errcode = '22023';
  end if;
  perform set_config('hcos.transfer_note', trim(p_reason), true);
  -- A changed amount is a new request: whoever agreed to the old one did not
  -- agree to this one.
  update public.stock_transfers
     set quantity = p_quantity, status = 'REQUESTED', decided_by_email = null, decided_at = null
   where id = t.id;
end;
$$;

create or replace function public.decide_stock_transfer(p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers := public.stock_transfer_ready(p_id, array['REQUESTED']::public.stock_transfer_status[]);
begin
  if t.requested_by = auth.uid() then
    raise exception 'the person who asked for a transfer cannot approve it'
      using errcode = '42501', hint = 'Segregation of duties: ask someone else to approve.';
  end if;
  if not p_approve and coalesce(trim(p_note), '') = '' then
    raise exception 'say why it is turned down' using errcode = '22023';
  end if;
  perform set_config('hcos.transfer_note', coalesce(trim(p_note), ''), true);
  update public.stock_transfers
     set status = case when p_approve then 'APPROVED' else 'REJECTED' end::public.stock_transfer_status,
         decided_by_email = auth.jwt() ->> 'email', decided_at = now()
   where id = t.id;
end;
$$;

create or replace function public.send_stock_transfer(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers := public.stock_transfer_ready(p_id, array['APPROVED']::public.stock_transfer_status[]);
  available numeric;
begin
  -- The same warning 0096 gives: more than the books say is there usually
  -- means the books are wrong, so it is named rather than allowed.
  select coalesce(sum(m.quantity), 0) into available
    from public.stock_movements m where m.product_id = t.product_id and m.location_id = t.from_location_id;
  if available < t.quantity then
    raise exception 'only % there to send, not %', available, t.quantity
      using errcode = '22023', hint = 'Count the room if that is wrong.';
  end if;
  insert into public.stock_movements (org_id, product_id, kind, quantity, unit, location_id, transfer_id, reason, note, occurred_at)
  values (t.org_id, t.product_id, 'TRANSFER', -t.quantity, t.unit, t.from_location_id, t.id, 'transfer out, on its way', t.note, now());
  update public.stock_transfers set status = 'IN_TRANSIT', sent_by_email = auth.jwt() ->> 'email', sent_at = now()
   where id = t.id;
end;
$$;

create or replace function public.receive_stock_transfer(p_id uuid, p_received numeric, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers := public.stock_transfer_ready(p_id, array['IN_TRANSIT']::public.stock_transfer_status[]);
begin
  if p_received is null or p_received < 0 then
    raise exception 'say how much arrived, zero or more' using errcode = '22023';
  end if;
  if p_received > t.quantity then
    raise exception 'more arrived (%) than was sent (%); count again, or the extra is a separate delivery', p_received, t.quantity
      using errcode = '22023';
  end if;
  if p_received < t.quantity and coalesce(trim(p_note), '') = '' then
    raise exception 'less arrived than was sent; say what happened to the rest' using errcode = '22023';
  end if;
  perform set_config('hcos.transfer_note', coalesce(trim(p_note), ''), true);
  if p_received > 0 then
    insert into public.stock_movements (org_id, product_id, kind, quantity, unit, location_id, transfer_id, reason, note, occurred_at)
    values (t.org_id, t.product_id, 'TRANSFER', p_received, t.unit, t.to_location_id, t.id, 'transfer in', nullif(trim(p_note), ''), now());
  end if;
  update public.stock_transfers
     set status = 'RECEIVED', received_qty = p_received, received_by_email = auth.jwt() ->> 'email', received_at = now()
   where id = t.id;
end;
$$;

create or replace function public.cancel_stock_transfer(p_id uuid, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.stock_transfers := public.stock_transfer_ready(p_id, array['REQUESTED', 'APPROVED']::public.stock_transfer_status[]);
begin
  if coalesce(trim(p_note), '') = '' then
    raise exception 'say why it is cancelled' using errcode = '22023';
  end if;
  perform set_config('hcos.transfer_note', trim(p_note), true);
  update public.stock_transfers set status = 'CANCELLED' where id = t.id;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'request_stock_transfer(uuid, uuid, uuid, numeric, text, text)',
    'change_stock_transfer_qty(uuid, numeric, text)',
    'decide_stock_transfer(uuid, boolean, text)',
    'send_stock_transfer(uuid)',
    'receive_stock_transfer(uuid, numeric, text)',
    'cancel_stock_transfer(uuid, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- What is on its way, and has been for how long.
create view public.stock_in_transit with (security_invoker = true) as
select t.id, t.org_id, t.product_id, p.name as product_name, t.quantity, t.unit,
       t.from_location_id, lf.name as from_name, t.to_location_id, lt.name as to_name,
       t.sent_at, t.sent_by_email
  from public.stock_transfers t
  join public.products p on p.id = t.product_id
  join public.locations lf on lf.id = t.from_location_id
  join public.locations lt on lt.id = t.to_location_id
 where t.status = 'IN_TRANSIT';
grant select on public.stock_in_transit to authenticated;
