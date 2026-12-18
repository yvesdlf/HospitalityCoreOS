-- ---------------------------------------------------------------------------
-- LOG-008: daily log history: a calendar, search, same-weekday compare
-- ---------------------------------------------------------------------------
-- Both functions are security invoker and read only through the log tables'
-- own policies: the Daily log section gates everything, and the SALES pull
-- is additionally behind Revenue (0200). A reader without Revenue therefore
-- gets net sales as null, which the screen shows as "not shown", never 0.
--
-- The figures are the ones the log photographed (its newest pull of each
-- kind, with a covers correction applied), not today's view of the takings:
-- a comparison of days is a comparison of what each log said at the time.
-- ---------------------------------------------------------------------------

create or replace function public.daily_log_history(p_org uuid, p_from date, p_to date)
returns table (on_date date, log_id uuid, status text, covers numeric, net_sales numeric,
               weather text, note_count integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select l.on_date, l.id, l.status::text,
         (select coalesce(p.override_value, (p.payload ->> 'covers')::numeric)
            from public.daily_log_data_pulls p where p.log_id = l.id and p.kind = 'COVERS'
           order by p.taken_at desc limit 1),
         (select (p.payload ->> 'net')::numeric
            from public.daily_log_data_pulls p where p.log_id = l.id and p.kind = 'SALES'
           order by p.taken_at desc limit 1),
         (select p.payload ->> 'conditions'
            from public.daily_log_data_pulls p where p.log_id = l.id and p.kind = 'WEATHER'
           order by p.taken_at desc limit 1),
         (select count(*)::integer from public.daily_log_notes n where n.log_id = l.id)
    from public.daily_logs l
   where l.org_id = p_org and l.on_date between p_from and p_to
   order by l.on_date;
$$;
revoke all on function public.daily_log_history(uuid, date, date) from public, anon;
grant execute on function public.daily_log_history(uuid, date, date) to authenticated;

/*
 * Words in the summary, a note or an addendum. The search text is matched
 * literally: % and _ typed by a person are escaped, so "50%" finds 50 % and
 * not every line containing "50".
 */
create or replace function public.daily_log_search(p_org uuid, p_q text)
returns table (on_date date, log_id uuid, found_in text, excerpt text)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select '%' || replace(replace(replace(btrim(p_q), '\', '\\'), '%', '\%'), '_', '\_') || '%' as pat
     where length(btrim(coalesce(p_q, ''))) >= 2
  ), hits as (
    select l.on_date, l.id as log_id, 'Summary' as found_in, l.summary as body
      from public.daily_logs l, q where l.org_id = p_org and l.summary ilike q.pat
    union all
    select l.on_date, l.id, 'Note', n.body
      from public.daily_log_notes n join public.daily_logs l on l.id = n.log_id, q
     where l.org_id = p_org and n.body ilike q.pat
    union all
    select l.on_date, l.id, 'Addendum', a.body
      from public.daily_log_addenda a join public.daily_logs l on l.id = a.log_id, q
     where l.org_id = p_org and a.body ilike q.pat
  )
  select h.on_date, h.log_id, h.found_in,
         -- Up to 60 characters either side of the first match, with an
         -- ellipsis only where something was actually cut.
         case when length(h.body) <= 160 then h.body
              else concat(case when w.s > 1 then '…' end,
                          substr(h.body, w.s, w.n),
                          case when w.s + w.n <= length(h.body) then '…' end) end
    from hits h
    cross join lateral (select greatest(strpos(lower(h.body), lower(btrim(p_q))) - 60, 1) as s,
                               120 + length(btrim(p_q)) as n) w
   order by h.on_date desc, h.found_in
   limit 100;
$$;
revoke all on function public.daily_log_search(uuid, text) from public, anon;
grant execute on function public.daily_log_search(uuid, text) to authenticated;
