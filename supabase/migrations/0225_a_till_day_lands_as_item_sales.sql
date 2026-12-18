-- ---------------------------------------------------------------------------
-- INT-003: a day of item sales from the till lands in sales_lines
-- ---------------------------------------------------------------------------
-- What the Simphony adapter hands over is one business day at one location:
-- per menu item, units sold and returned, and the till's sales, discount and
-- tax totals. This writes it as a sales period of one day, source POS, one
-- line per till item.
--
-- The till's item number is kept as pos_item_code on every line. Where it
-- matches exactly one dish through menu_items.pos_item_code, the line names
-- that dish; otherwise the line lands without one, and sales_codes_unmapped
-- (0093) lists it for somebody to map. Nothing is dropped for being unknown.
--
-- Two till items that map to the same dish on the same day are refused, not
-- summed. sales_lines allows one figure per dish per period (0018), and which
-- of two buttons was the real dish is the operator's question. The refusal
-- names both, and the adapter parks the day for a person.
--
-- A corrected day replaces the earlier one from the same connection: the old
-- period is deleted and the new one written. That is refused once stock has
-- been consumed against the old period (consumption_posted_at). Stock that
-- has moved is not quietly re-moved; a person decides.
--
-- Units are slsCnt less rtnCnt: a return is a portion that did not go out.
-- net_sales is left empty, because whether Oracle's discount total is signed
-- has not been seen in a live response. The gross, discount and tax land as
-- sent, in their own columns.
-- ---------------------------------------------------------------------------

alter table public.sales_periods
  add column if not exists integration_connection_id uuid
    references public.integration_connections(id) on delete set null;
create unique index if not exists sales_periods_one_till_day
  on public.sales_periods (integration_connection_id, starts_on)
  where integration_connection_id is not null;

create or replace function public.import_pos_item_sales(
  p_connection uuid, p_business_date date, p_lines jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
  old record;
  period uuid;
  clash text;
  bad text;
begin
  select id, org_id, name, provider into c from public.integration_connections where id = p_connection;
  if c is null or not public.integration_may_drive(c.org_id) then
    raise exception 'only an administrator of this venue may run this connection' using errcode = '42501';
  end if;
  if p_business_date is null or p_business_date > (now() at time zone 'utc')::date + 1 then
    raise exception 'business date % is in the future', p_business_date using errcode = '22023';
  end if;
  if jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'a day with no lines is not written' using errcode = '22023';
  end if;

  -- Every line checked before any is written.
  select string_agg(format('item %s: %s', coalesce(l ->> 'miNum', '?'), why), '; ') into bad
    from jsonb_array_elements(p_lines) l,
         lateral (select case
           when coalesce(btrim(l ->> 'miNum'), '') = '' then 'no item number'
           when (l ->> 'slsCnt') !~ '^-?[0-9]+(\.[0-9]+)?$' then 'units sold is not a number'
           when coalesce(l ->> 'rtnCnt', '0') !~ '^-?[0-9]+(\.[0-9]+)?$' then 'returns is not a number'
           when (l ->> 'slsCnt')::numeric - coalesce((l ->> 'rtnCnt')::numeric, 0) < 0 then 'more returned than sold'
           end as why) w
   where why is not null;
  if bad is not null then
    raise exception 'the day was not written: %', bad using errcode = '22023';
  end if;

  -- Which dish each till item is, where exactly one dish answers.
  create temporary table if not exists _pos_day (code text, recipe_id uuid, units numeric, gross numeric,
    discount numeric, tax numeric) on commit drop;
  truncate _pos_day;
  insert into _pos_day
  select l ->> 'miNum',
         (select case when count(distinct mi.recipe_id) = 1 then min(mi.recipe_id::text)::uuid end
            from public.menu_items mi
           where mi.org_id = c.org_id and mi.recipe_id is not null
             and lower(btrim(mi.pos_item_code)) = lower(btrim(l ->> 'miNum'))),
         (l ->> 'slsCnt')::numeric - coalesce((l ->> 'rtnCnt')::numeric, 0),
         nullif(l ->> 'slsTtl', '')::numeric,
         nullif(l ->> 'dscTtl', '')::numeric,
         nullif(l ->> 'vatTtl', '')::numeric
    from jsonb_array_elements(p_lines) l;

  select string_agg(format('%s (till items %s)', r.name, codes), '; ') into clash
    from (select recipe_id, string_agg(code, ', ' order by code) as codes
            from _pos_day where recipe_id is not null group by recipe_id having count(*) > 1) d
    join public.recipes r on r.id = d.recipe_id;
  if clash is not null then
    raise exception 'two till items are the same dish on one day, which is for a person to sort out: %', clash
      using errcode = '23505';
  end if;

  select id, consumption_posted_at into old from public.sales_periods
   where integration_connection_id = p_connection and starts_on = p_business_date;
  if old.id is not null then
    if old.consumption_posted_at is not null then
      raise exception 'stock has already been used against % from this till; the correction was not written', p_business_date
        using errcode = '55000';
    end if;
    delete from public.sales_periods where id = old.id;
  end if;

  insert into public.sales_periods (org_id, name, starts_on, ends_on, source, source_file, integration_connection_id, actor_email)
  values (c.org_id, format('%s %s', c.name, p_business_date), p_business_date, p_business_date, 'POS',
          c.provider, p_connection, coalesce(auth.jwt() ->> 'email', 'scheduler'))
  returning id into period;

  insert into public.sales_lines (org_id, period_id, recipe_id, units_sold, business_date, pos_item_code,
                                  gross_amount, discount_amount, tax_amount)
  select c.org_id, period, recipe_id, units, p_business_date, code, gross, discount, tax from _pos_day;

  return period;
end;
$$;
revoke all on function public.import_pos_item_sales(uuid, date, jsonb) from public, anon;
grant execute on function public.import_pos_item_sales(uuid, date, jsonb) to authenticated, service_role;

/*
 * The scheduled run reads which connections to pull as the service role, and
 * 0224 granted the table to nobody but the browser. Found by the first run of
 * simphony-pull against the stand-in server: "permission denied for table
 * integration_connections". The secret's pointer stays ungranted here too;
 * the runner reads the credential through integration_secret().
 */
grant select (id, org_id, provider, name, business_unit_id, settings, active, expected_every, created_at)
  on public.integration_connections to service_role;
