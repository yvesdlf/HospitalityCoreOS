-- ---------------------------------------------------------------------------
-- The daily log pulls the day's figures (LOG-004)
-- ---------------------------------------------------------------------------
-- Covers and sales come from daily_takings (0065), stamped with where they
-- came from and when, into daily_log_data_pulls (0199). A photograph: a
-- takings correction next week does not rewrite what the log said on the
-- night, and a second pull is a second row beside the first.
--
-- Definer, for one reason: covers sit in daily_takings, which Revenue guards,
-- and how busy the day was is not a sales figure. A duty manager without
-- Revenue gets the covers and no sales row at all, which is the spec's
-- "server never sends hidden data" with nothing to hide.
--
-- Weather is typed by hand (source 'manual') until INT-008 chooses a provider
-- and its licence is checked; that is an insert from the screen, not this.
-- ---------------------------------------------------------------------------

create or replace function public.pull_daily_log_figures(p_log uuid)
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  lg record;
  covers_payload jsonb;
  sales_payload jsonb;
  pulled text[] := array['COVERS'];
begin
  select l.id, l.org_id, l.on_date, l.status into lg from public.daily_logs l where l.id = p_log;
  if not found or not public.can_read_section('DAILY_LOG', lg.org_id) then
    raise exception 'there is no such log' using errcode = 'no_data_found';
  end if;
  if not public.can_write_section('DAILY_LOG', lg.org_id, null) then
    raise exception 'you do not have edit access to the daily log' using errcode = 'insufficient_privilege';
  end if;
  -- The lock on a submitted log is the child trigger's (0199); it fires on the inserts below.

  /*
   * A blank is not a zero (AGENTS.md §10). No takings for the day, or takings
   * with no covers counted, is recorded as unknown, never as an empty room.
   */
  select jsonb_build_object(
           'covers', case when count(t.covers) = 0 then null else sum(t.covers) end,
           'by_department', coalesce(jsonb_agg(jsonb_build_object('department', b.name, 'covers', t.covers)
                                       order by b.name) filter (where t.covers is not null), '[]'::jsonb),
           'takings_rows', count(t.id))
    into covers_payload
    from public.daily_takings t
    join public.business_units b on b.id = t.business_unit_id
   where t.org_id = lg.org_id and t.on_date = lg.on_date;

  insert into public.daily_log_data_pulls (log_id, kind, source, payload)
  values (p_log, 'COVERS', 'daily_takings', covers_payload);

  if public.can_read_section('REVENUE', lg.org_id) then
    -- Amounts as text: numeric(18,5) through JSON numbers would round.
    select jsonb_build_object(
             'gross', case when count(t.id) = 0 then null else sum(t.gross_amount)::text end,
             'net', case when count(t.id) = 0 then null else sum(t.net_amount)::text end,
             'by_channel', coalesce(jsonb_agg(jsonb_build_object('channel', c.name, 'department', b.name,
                                     'gross', t.gross_amount::text, 'net', t.net_amount::text)
                                     order by c.name, b.name) filter (where t.id is not null), '[]'::jsonb))
      into sales_payload
      from public.daily_takings t
      join public.revenue_channels c on c.id = t.channel_id
      join public.business_units b on b.id = t.business_unit_id
     where t.org_id = lg.org_id and t.on_date = lg.on_date;

    insert into public.daily_log_data_pulls (log_id, kind, source, payload)
    values (p_log, 'SALES', 'daily_takings', sales_payload);
    pulled := array_append(pulled, 'SALES');
  end if;

  return pulled;
end $$;

revoke all on function public.pull_daily_log_figures(uuid) from public, anon;
grant execute on function public.pull_daily_log_figures(uuid) to authenticated;
