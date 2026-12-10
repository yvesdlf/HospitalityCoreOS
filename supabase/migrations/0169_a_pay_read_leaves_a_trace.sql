-- ---------------------------------------------------------------------------
-- IAM-004 · Pay is read through a door that writes down who opened it, and
-- staff read their own
-- ---------------------------------------------------------------------------
-- Acceptance: owner-only default; staff own-record policy; audited reads.
--
-- Owner-only default was already true: Pay is never granted by role (0064,
-- and now `seeded_by_role = false`, 0165/0168). 13_pay.sql proves it.
--
-- Audited reads are the part Postgres does not give for free. There is no
-- trigger on SELECT, and a PostgREST GET runs in a read-only transaction, so
-- a read cannot write its own log line. So individual pay (rates, and the
-- lines of a payroll run) is readable only inside a transaction that has
-- said it is a pay read — `hcos.pay_read` — and the only way an API caller
-- can say so is through `read_pay_rates` / `read_payroll_lines`, which log
-- first and read second. `set_config` is not exposed through the API, so a
-- direct GET of the table returns nothing at all, rather than everything
-- unlogged.
--
-- The functions are security INVOKER. The section rules stay where they are,
-- in the policies; the gate is added to them, not substituted for them, so
-- the read functions cannot be more generous than the table ever was.
--
-- Labour cost (rates × hours, 0064/0114/0116/0140) reads rates through
-- `pay_rate_on`. That is made a definer with the same section test, so the
-- dashboards keep working; those reads are not logged, and PROGRESS.md names
-- it. A figure per employee-day is still a pay read in spirit.
-- ---------------------------------------------------------------------------

-- ── 1 · The log ────────────────────────────────────────────────────────────

create table public.pay_reads (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  actor_user_id uuid not null,
  actor_email text,
  what text not null check (what in ('PAY_RATES', 'PAYROLL_LINES')),
  employee_id uuid,
  run_id uuid,
  rows_read integer not null,
  read_at timestamptz not null default now()
);
create index pay_reads_org_at on public.pay_reads (org_id, read_at desc);

comment on table public.pay_reads is
  'Who read individual pay, when, and how many rows. Append-only: written by log_pay_read, never updated or deleted.';

alter table public.pay_reads enable row level security;
-- Who looked at pay is itself sensitive; owners and administrators read it.
create policy pay_reads_read on public.pay_reads for select to authenticated
  using (public.can_read_section('ADMIN', org_id)
         or exists (select 1 from public.organization_members m
                     where m.organization_id = pay_reads.org_id
                       and m.user_id = (select auth.uid()) and m.role = 'OWNER'));
grant select on public.pay_reads to authenticated;
-- No insert, update or delete grant: the ledger rule (AGENTS.md §4).

insert into public.section_read_rules (table_name, section_code)
values ('pay_reads', 'ADMIN')
on conflict (table_name) do update set section_code = excluded.section_code;

-- ── 2 · The gate, added to the existing rules ──────────────────────────────

create or replace function public.in_pay_read()
returns boolean
language sql
stable
set search_path = ''
as $$ select coalesce(current_setting('hcos.pay_read', true), '') = 'on' $$;

create or replace function public.log_pay_read(
  p_org uuid, p_what text, p_employee uuid, p_run uuid, p_rows integer)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.pay_reads (org_id, actor_user_id, actor_email, what, employee_id, run_id, rows_read)
  select p_org, auth.uid(), nullif(lower(coalesce(auth.jwt() ->> 'email', '')), ''),
         p_what, p_employee, p_run, coalesce(p_rows, 0)
   where auth.uid() is not null
     and public.in_pay_read()
     and p_org in (select public.auth_org_ids() union select public.auth_employee_org());
$$;
/*
 * Callable, because the read functions run as the caller. It only ever
 * writes the caller's own uid, and only while a pay read is open — which an
 * API caller cannot open except through a read function — so the most anyone
 * can do with it directly is nothing.
 */
revoke all on function public.log_pay_read(uuid, text, uuid, uuid, integer) from public, anon;
grant execute on function public.log_pay_read(uuid, text, uuid, uuid, integer) to authenticated;

drop policy pay_rates_read on public.pay_rates;
create policy pay_rates_read on public.pay_rates for select to authenticated
  using (public.in_pay_read()
         and public.can_read_section('PAY', org_id, public.pay_unit_of_employee(employee_id)));

-- A member of staff reads their own rate; nobody else's (IAM spec).
create policy pay_rates_own on public.pay_rates for select to authenticated
  using (public.in_pay_read() and employee_id = public.auth_employee_id());

drop policy payroll_lines_read on public.payroll_lines;
create policy payroll_lines_read on public.payroll_lines for select to authenticated
  using (public.in_pay_read()
         and public.can_read_section('PAY', org_id, business_unit_id));

/*
 * Their own line of a run that has gone to the provider: a draft is the
 * office's working, not anybody's pay yet. A definer, because the run is
 * behind its own policy and the two policies would otherwise read each other.
 */
create or replace function public.is_my_exported_run(p_run uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.payroll_runs r
      join public.payroll_lines l on l.run_id = r.id
     where r.id = p_run and r.status = 'EXPORTED'
       and l.employee_id = public.auth_employee_id());
$$;
grant execute on function public.is_my_exported_run(uuid) to authenticated;

create policy payroll_lines_own on public.payroll_lines for select to authenticated
  using (public.in_pay_read()
         and employee_id = public.auth_employee_id()
         and public.is_my_exported_run(run_id));

-- The run's dates and status, so their line has a period to belong to.
create policy payroll_runs_own on public.payroll_runs for select to authenticated
  using (public.is_my_exported_run(id));

/*
 * 0114's write policy was `for all`, which includes SELECT, and policies are
 * OR'd: it was a second read route that asked for Pay on the whole venue and
 * nothing about the gate. Split into the three writes it meant.
 */
drop policy payroll_lines_write on public.payroll_lines;
create policy payroll_lines_insert on public.payroll_lines for insert to authenticated
  with check (public.auth_can_write(org_id) and public.can_read_section('PAY', org_id));
create policy payroll_lines_update on public.payroll_lines for update to authenticated
  using (public.in_pay_read() and public.auth_can_write(org_id) and public.can_read_section('PAY', org_id))
  with check (public.auth_can_write(org_id) and public.can_read_section('PAY', org_id));
create policy payroll_lines_delete on public.payroll_lines for delete to authenticated
  using (public.in_pay_read() and public.auth_can_write(org_id) and public.can_read_section('PAY', org_id));

-- ── 3 · The doors ──────────────────────────────────────────────────────────

/*
 * The log line is written per venue whose rows were read, counted with the
 * same policies as the read itself. The first draft logged under the
 * caller's default venue, and a member of staff's default venue is the one
 * sign-up made them owner of — so Pat reading their own wage at Demo Kitchen
 * was recorded against Pat's empty sign-up venue, where Demo Kitchen's
 * owner would never see it. A read that returns nothing logs nothing.
 */
create or replace function public.read_pay_rates(p_employee uuid default null)
returns setof public.pay_rates
language plpgsql
volatile
set search_path = ''
as $$
declare
  v record;
begin
  perform set_config('hcos.pay_read', 'on', true);
  for v in select r.org_id, count(*)::integer as n from public.pay_rates r
            where p_employee is null or r.employee_id = p_employee
            group by r.org_id loop
    perform public.log_pay_read(v.org_id, 'PAY_RATES', p_employee, null, v.n);
  end loop;
  return query
    select r.* from public.pay_rates r
     where p_employee is null or r.employee_id = p_employee
     order by r.effective_from desc;
  perform set_config('hcos.pay_read', '', true);
end $$;

create or replace function public.read_payroll_lines(p_run uuid)
returns setof public.payroll_export_lines
language plpgsql
volatile
set search_path = ''
as $$
declare
  v record;
begin
  perform set_config('hcos.pay_read', 'on', true);
  for v in select l.org_id, count(*)::integer as n from public.payroll_lines l
            where l.run_id = p_run group by l.org_id loop
    perform public.log_pay_read(v.org_id, 'PAYROLL_LINES', null, p_run, v.n);
  end loop;
  return query
    select l.* from public.payroll_export_lines l
     where l.run_id = p_run
     order by l.employee_name;
  perform set_config('hcos.pay_read', '', true);
end $$;

grant execute on function public.read_pay_rates(uuid) to authenticated;
grant execute on function public.read_payroll_lines(uuid) to authenticated;

-- ── 4 · Labour cost keeps its rate, by the same section rule ───────────────

/*
 * Was security invoker, reading pay_rates under the caller's policies. With
 * the gate it would return nothing outside a pay read, and every labour-cost
 * figure would silently become "no rate set". As a definer it applies the
 * section test itself, the one pay_rates_read applies.
 */
create or replace function public.pay_rate_on(p_employee uuid, p_day date)
returns table (basis public.pay_basis, amount numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select r.basis, r.amount
    from public.pay_rates r
   where r.employee_id = p_employee
     and r.effective_from <= p_day
     and (auth.uid() is null
          or public.can_read_section('PAY', r.org_id, public.pay_unit_of_employee(r.employee_id)))
   order by r.effective_from desc
   limit 1;
$$;
