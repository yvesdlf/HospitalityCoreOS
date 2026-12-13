-- ---------------------------------------------------------------------------
-- LOG-007: a submitted day's log is shared, in the app and by email
-- ---------------------------------------------------------------------------
-- share_daily_log(log, note) raises DAILY_LOG_SHARED through notify() (0027).
-- From there it is an ordinary notification: the in-app list shows it to
-- whoever may read DAILY_LOG (notification_section, 0083 and 0187), and the
-- outbox (0031, 0070) sends it on every channel the venue has switched on,
-- email included. The body is the digest: the day in a few lines.
--
-- What the digest leaves out, and why:
--   Sales. An email channel has one address and the database cannot know
--   whether the person reading that inbox may see Revenue. The in-app list
--   is gated by DAILY_LOG alone. So the figure that Revenue guards stays on
--   the log, where 0199's policy decides who sees it.
--   Notes for a single outlet. A reader scoped to one outlet does not see
--   another's notes on the log (0199), and a notice to the whole venue would
--   show them. The digest carries venue-wide notes and says how many more
--   are on the log.
-- Only a submitted log is shared: what is sent is the record, not a draft
-- that changes after the email has gone.
-- ---------------------------------------------------------------------------

insert into public.notification_kind_sections (kind, section, note) values
  ('DAILY_LOG_SHARED', 'DAILY_LOG', 'The day''s log, shared once submitted (0202).')
  on conflict (kind) do nothing;

create or replace function public.daily_log_digest(p_log uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  lg public.daily_logs;
  lines text[] := '{}';
  c public.daily_log_data_pulls;
  w public.daily_log_data_pulls;
  more integer;
begin
  select * into lg from public.daily_logs where id = p_log;

  lines := lines || format('Submitted by %s at %s.', lg.submitted_by_email,
                           to_char(lg.submitted_at, 'YYYY-MM-DD HH24:MI'));

  lines := lines || coalesce(
    (select 'In charge: ' || string_agg(p.service || ', ' || coalesce(nullif(concat_ws(' ', e.first_name, e.last_name), ''), p.person_in_charge_name), '; ' order by p.sort_order, p.service)
       from public.daily_log_periods p left join public.employees e on e.id = p.person_in_charge_employee_id
      where p.log_id = p_log),
    'In charge: not recorded.');

  select * into c from public.daily_log_data_pulls
   where log_id = p_log and kind = 'COVERS' order by taken_at desc limit 1;
  lines := lines || case
    when c.id is null then 'Covers: not pulled.'
    when c.override_value is not null then format('Covers: %s (the takings said %s: %s).',
      trim(trailing '.' from trim(trailing '0' from c.override_value::text)),
      coalesce(c.payload ->> 'covers', 'unknown'), c.override_reason)
    else 'Covers: ' || coalesce(c.payload ->> 'covers', 'unknown, none were recorded') || '.' end;

  select * into w from public.daily_log_data_pulls
   where log_id = p_log and kind = 'WEATHER' order by taken_at desc limit 1;
  if w.id is not null then
    lines := lines || ('Weather: ' || concat_ws(', ', w.payload ->> 'conditions',
      'high ' || (w.payload ->> 'high_c') || ' °C', 'low ' || (w.payload ->> 'low_c') || ' °C') || '.');
  end if;

  if nullif(btrim(lg.summary), '') is not null then
    lines := lines || ('Summary: ' || btrim(lg.summary));
  end if;

  lines := lines || coalesce(
    (select array_agg('- ' || n.body order by n.created_at)
       from public.daily_log_notes n where n.log_id = p_log and n.business_unit_id is null), '{}');

  select count(*) into more from public.daily_log_notes where log_id = p_log and business_unit_id is not null;
  if more > 0 then
    lines := lines || format('%s more note%s for single outlets, on the log.', more, case when more = 1 then '' else 's' end);
  end if;

  -- array_append, not ||: an untyped literal after || is read as an array ("malformed array literal").
  lines := array_append(lines, 'Sales are on the log for those who may see them.');
  return array_to_string(lines, E'\n');
end;
$$;

-- The digest reads past row security; only share_daily_log calls it, after its own checks.
revoke execute on function public.daily_log_digest(uuid) from public, anon, authenticated;

create or replace function public.share_daily_log(p_log uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  lg public.daily_logs;
begin
  select * into lg from public.daily_logs where id = p_log;
  -- The same words for a log that does not exist and one the caller may not read.
  if not found or not public.can_read_section('DAILY_LOG', lg.org_id) then
    raise exception 'no such log' using errcode = '42501';
  end if;
  if not public.can_write_section('DAILY_LOG', lg.org_id, null) then
    raise exception 'sharing the daily log needs write access to it' using errcode = '42501';
  end if;
  if lg.status <> 'SUBMITTED' then
    raise exception 'a log is shared once it is submitted, so what is sent does not change afterwards'
      using errcode = '55000';
  end if;

  perform public.notify(
    lg.org_id, 'DAILY_LOG_SHARED',
    format('Daily log, %s', to_char(lg.on_date, 'FMDay DD Mon YYYY')),
    concat_ws(E'\n\n',
      nullif(btrim(p_note), '') || E'\n(' || coalesce(auth.jwt() ->> 'email', 'someone') || ')',
      public.daily_log_digest(p_log)),
    null, null, 'daily_log', p_log);
end;
$$;

revoke execute on function public.share_daily_log(uuid, text) from public, anon;
grant execute on function public.share_daily_log(uuid, text) to authenticated;
