-- ---------------------------------------------------------------------------
-- INV-002: a count is blind or guided, and says which
-- ---------------------------------------------------------------------------
-- Blind: the counter does not see what the books expect (the default, and
-- the only kind before this). Guided: they do, which is quicker for a spot
-- check of a few lines and weaker as evidence, because somebody who can see
-- "expected 4" tends to write 4.
--
-- Not a security control, and not presented as one. Anybody who may count
-- may also read stock on hand elsewhere in the app; what the database holds
-- is the record of which kind of count it was, fixed once counting starts,
-- so an approver and every later report know how much weight it bears.
-- ---------------------------------------------------------------------------

alter table public.stocktakes
  add column if not exists count_mode text not null default 'BLIND'
  check (count_mode in ('BLIND', 'GUIDED'));

create or replace function public.stocktake_mode_is_fixed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.count_mode is distinct from old.count_mode and old.status <> 'OPEN' then
    raise exception 'whether the books are shown is fixed once counting starts; this count is %', lower(old.status::text)
      using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger stocktakes_mode_is_fixed before update on public.stocktakes
  for each row execute function public.stocktake_mode_is_fixed();
