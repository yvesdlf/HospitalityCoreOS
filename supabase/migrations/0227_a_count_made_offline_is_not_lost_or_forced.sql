-- ---------------------------------------------------------------------------
-- PLT-007: a count made offline is neither lost nor forced over somebody else's
-- ---------------------------------------------------------------------------
-- The offline layer (docs/adr/0001-offline-sync.md) keeps a person's writes on
-- the device and sends them when the connection comes back. That makes one
-- new situation possible: two people count the same shelf while one of them
-- is offline, and the later send would quietly overwrite the earlier count.
--
-- Each count line now carries a version, bumped by the database on every
-- change. A device sends the version it last saw along with its count.
--
--   same version         the count is saved; the new version comes back
--   same figure already  nothing to do; saved (a resend after a lost answer)
--   anything else        CONFLICT: nothing is written, and the answer carries
--                        what is there now, who counted it and when, so the
--                        person sees both figures and chooses
--
-- Choosing "use mine" is an ordinary save against the version the conflict
-- reported, so it, too, is refused if the line moved again meanwhile.
--
-- Everything else about a count line is unchanged: the same triggers judge
-- the write (a closed count cannot change; the section guard), because this
-- function updates the row as the caller rather than around them.
--
-- And it is the only way a signed-in person changes a count. A plain UPDATE
-- carries no version, so allowing it beside record_count would make the
-- check optional: the screen that forgot it would overwrite without asking.
-- Scripts, seeds and the database's own functions are not signed-in people
-- and are not affected.
-- ---------------------------------------------------------------------------

alter table public.stocktake_lines add column if not exists version integer not null default 1;

create or replace function public.bump_stocktake_line_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.counted_qty is distinct from old.counted_qty
     and current_user = 'authenticated'
     and coalesce(current_setting('hcos.count_checked', true), '') <> 'on' then
    raise exception 'a count is saved through record_count, which checks that nobody else counted the line meanwhile'
      using errcode = '42501';
  end if;
  if new.counted_qty is distinct from old.counted_qty or new.note is distinct from old.note then
    new.version := old.version + 1;
  else
    new.version := old.version;
  end if;
  return new;
end;
$$;

create trigger stocktake_lines_zz_version before update on public.stocktake_lines
  for each row execute function public.bump_stocktake_line_version();

create or replace function public.record_count(
  p_line uuid, p_counted numeric, p_base_version integer, p_note text default null)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  cur record;
  saved record;
begin
  select id, counted_qty, version, counted_by_email, counted_at, note
    into cur
    from public.stocktake_lines where id = p_line
     for update;
  if cur.id is null then
    -- Not there, or not this person's to see: the same answer either way.
    raise exception 'no such count line' using errcode = 'P0002';
  end if;

  if cur.counted_qty is not distinct from p_counted and cur.note is not distinct from coalesce(p_note, cur.note) then
    return jsonb_build_object('status', 'SAVED', 'version', cur.version);
  end if;

  if cur.version <> p_base_version then
    return jsonb_build_object(
      'status', 'CONFLICT',
      'version', cur.version,
      'counted_qty', cur.counted_qty,
      'counted_by', cur.counted_by_email,
      'counted_at', cur.counted_at);
  end if;

  perform set_config('hcos.count_checked', 'on', true);
  update public.stocktake_lines
     set counted_qty = p_counted, note = coalesce(p_note, note)
   where id = p_line
  returning version into saved;
  perform set_config('hcos.count_checked', 'off', true);
  if not found then
    -- RLS let the caller read the line but not change it.
    raise exception 'you may not change this count' using errcode = '42501';
  end if;
  return jsonb_build_object('status', 'SAVED', 'version', saved.version);
end;
$$;
revoke all on function public.record_count(uuid, numeric, integer, text) from public, anon;
grant execute on function public.record_count(uuid, numeric, integer, text) to authenticated;

-- The device needs the version it is looking at. Same view as 0166, with the
-- version added at the end (the only change create or replace allows).
create or replace view public.stocktake_variance with (security_invoker = true) as
 SELECT l.org_id,
    l.stocktake_id,
    s.reference,
    s.status,
    s.snapshot_at,
    l.id AS stocktake_line_id,
    l.product_id,
    p.name AS product_name,
    p.category,
    l.expected_qty,
    l.counted_qty,
    l.count_unit,
        CASE
            WHEN (l.counted_qty IS NULL) THEN NULL::numeric
            ELSE (l.counted_qty - l.expected_qty)
        END AS difference_qty,
    pc.gross_price_per_unit,
        CASE
            WHEN (l.counted_qty IS NULL) THEN NULL::numeric
            WHEN (NOT public.can_read_section('COSTS'::text, l.org_id)) THEN NULL::numeric
            ELSE (((l.counted_qty - l.expected_qty) * COALESCE(pc.gross_price_per_unit, (0)::numeric)))::numeric(18,5)
        END AS difference_value,
    (l.counted_qty IS NULL) AS not_counted,
    l.version,
    l.counted_by_email,
    l.counted_at
   FROM (((public.stocktake_lines l
     JOIN public.stocktakes s ON ((s.id = l.stocktake_id)))
     JOIN public.products p ON ((p.id = l.product_id)))
     LEFT JOIN public.product_costs pc ON ((pc.product_id = p.id)));
