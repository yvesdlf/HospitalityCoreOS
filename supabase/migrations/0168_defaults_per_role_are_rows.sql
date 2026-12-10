-- ---------------------------------------------------------------------------
-- IAM-002 · What a role gets by default is a table, and seeing a supplier's
-- price is not the same as seeing the supplier
-- ---------------------------------------------------------------------------
-- Two changes, one reason: the defaults decide who sees money on day one.
--
-- 1. Until now the defaults lived in the body of `seed_member_access` as a
--    CASE. Every change to them was a rewrite of that function, which is the
--    shape AGENTS.md §2 records losing a line five times. They are rows of
--    `role_section_defaults` now; a later default is an UPDATE, and the matrix
--    the SRS documents is a SELECT rather than a reading of plpgsql.
--
-- 2. The SRS separates "view supplier prices" from working with suppliers
--    (IAM spec, Permissions). Here they were one grant: anybody with Suppliers
--    read every pack price, and every CHEF got Suppliers WRITE by role, so a
--    commis who could not see what a dish costs (0166) could still read what
--    each of its ingredients costs from the supplier list. Now a supplier
--    price is read with Costs, or by whoever may *write* Suppliers (the buyer,
--    who has to see a price to set it), and CHEF joins with Suppliers READ.
--
-- Existing grants are left as they are. A venue's chefs keep whatever was
-- granted to them, by role or by hand; the change is what a new member gets.
-- Lowering live grants silently is a decision for the venue, not a migration.
-- ---------------------------------------------------------------------------

-- ── 1 · The defaults, as data ──────────────────────────────────────────────

create table public.role_section_defaults (
  role public.org_role not null,
  section_code text not null references public.app_sections(code) on delete cascade,
  level public.access_level not null,
  primary key (role, section_code)
);

comment on table public.role_section_defaults is
  'What joining a venue in a role grants, per section. A section with seeded_by_role = false is never granted by role whatever is here (Pay, Costs).';

alter table public.role_section_defaults enable row level security;
-- Readable by any member: it is the published matrix, not anybody's grant.
create policy role_section_defaults_read on public.role_section_defaults
  for select to authenticated using (true);
grant select on public.role_section_defaults to authenticated;

/*
 * The same answers 0081/0165's CASE gave, written out once, except CHEF on
 * Suppliers. OWNER has no rows: an owner holds WRITE everywhere implicitly.
 * A section added later with no row here is granted nothing by role, which is
 * the safe direction to be wrong in; `13_pay.sql` counts them.
 */
insert into public.role_section_defaults (role, section_code, level)
select r.role, s.code,
       case
         when r.role = 'ADMIN' then 'WRITE'
         when r.role = 'CHEF' then
           case
             when s.code = 'ADMIN' then 'NONE'
             when s.code in ('PARAMETERS', 'SUPPLIERS') then 'READ'
             else 'WRITE'
           end
         else
           case when s.code in ('ADMIN', 'HR_CASES') then 'NONE' else 'READ' end
       end::public.access_level
  from (values ('ADMIN'::public.org_role), ('CHEF'), ('VIEWER')) r(role)
  cross join public.app_sections s;

/*
 * Rewritten once, so that it never has to be again: the loop reads the table.
 * The seeding marker and the conflict target are 0081's, unchanged.
 */
create or replace function public.seed_member_access()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.role = 'OWNER' then
    return new;
  end if;

  perform set_config('ccos.seeding_access_for', new.user_id::text, true);

  insert into public.member_access (org_id, user_id, section_code, level)
  select new.organization_id, new.user_id, d.section_code, d.level
    from public.role_section_defaults d
    join public.app_sections s on s.code = d.section_code
   where d.role = new.role
     and s.seeded_by_role
     and d.level <> 'NONE'
  on conflict (org_id, user_id, section_code) where business_unit_id is null
    do nothing;
  return new;
end;
$$;

-- ── 2 · A supplier's price is read with Costs, or by the buyer ─────────────

/*
 * Write on Suppliers is the buyer's grant: they negotiate the price and must
 * see it to enter it. Read on Suppliers is everybody who needs a supplier's
 * name, phone and delivery days, and that is not a reason to see the price.
 */
create or replace function public.can_read_supplier_prices(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.can_read_section('COSTS', p_org)
      or public.can_write_section('SUPPLIERS', p_org);
$$;
grant execute on function public.can_read_supplier_prices(uuid) to authenticated;

-- The grant is per venue, so it names the venue; no separate membership
-- test (25_section_reads.sql refuses a read policy that leans on one).
drop policy supplier_prices_read on public.supplier_prices;
create policy supplier_prices_read on public.supplier_prices
  for select to authenticated
  using (public.can_read_supplier_prices(org_id));

drop policy costs_read on public.product_supplier_costs;
create policy costs_read on public.product_supplier_costs
  for select to authenticated
  using (public.can_read_supplier_prices(org_id));
