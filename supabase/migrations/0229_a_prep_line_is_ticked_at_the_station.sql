-- ---------------------------------------------------------------------------
-- PRO-002: a prep line is ticked off at the station, with or without signal
-- ---------------------------------------------------------------------------
-- The station tablet shows the day's prep list and a cook ticks a line when
-- it is made. Two tablets in one kitchen, either of them offline, is normal,
-- so a tick follows ADR 0001 exactly as a count does: kept on the device,
-- sent with the version it was made against, and a tick that disagrees with
-- one somebody else made meanwhile is shown beside it, not forced over it.
--
-- A tick is "this is done", not "this was made and used up stock". Recording
-- a batch, with what it consumed and from which lot, stays on Production,
-- where the variance comes from. A station ticks far more often than anybody
-- will weigh a batch, and mixing the two would either slow the station down
-- or put guesses into the stock ledger.
-- ---------------------------------------------------------------------------

create table public.prep_ticks (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  plan_id uuid not null references public.production_plans(id) on delete cascade,
  sub_recipe_id uuid not null references public.sub_recipes(id) on delete cascade,
  done boolean not null,
  version integer not null default 1,
  ticked_by_email text,
  ticked_at timestamptz not null default now(),
  unique (plan_id, sub_recipe_id)
);

alter table public.prep_ticks enable row level security;

create policy prep_ticks_read on public.prep_ticks for select to authenticated
  using (public.can_read_section('PRODUCTION', org_id));

-- No insert, update or delete policy and no write grant: a tick is written
-- by record_prep_tick and nothing else, so nobody can skip the version check.
grant select on public.prep_ticks to authenticated;

create or replace function public.record_prep_tick(
  p_plan uuid, p_sub_recipe uuid, p_done boolean, p_base_version integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  plan_org uuid;
  cur record;
  saved integer;
begin
  -- The caller's rights, asked explicitly, because a definer function is
  -- not subject to row-level security.
  select org_id into plan_org from public.production_plans where id = p_plan;
  if plan_org is null or not public.can_read_section('PRODUCTION', plan_org) then
    raise exception 'no such prep list' using errcode = 'P0002';
  end if;
  if not public.can_write_section('PRODUCTION', plan_org) then
    raise exception 'you do not have edit access to PRODUCTION' using errcode = '42501';
  end if;
  if not exists (select 1 from public.sub_recipes where id = p_sub_recipe and org_id = plan_org) then
    raise exception 'that preparation is not on this venue''s list' using errcode = '22023';
  end if;

  select id, done, version, ticked_by_email, ticked_at into cur
    from public.prep_ticks where plan_id = p_plan and sub_recipe_id = p_sub_recipe
     for update;

  if cur.id is null then
    if p_base_version <> 0 then
      -- The device saw a tick that is no longer there; cannot happen today
      -- (ticks are never deleted) and is answered as a conflict if it does.
      return jsonb_build_object('status', 'CONFLICT', 'version', 0, 'counted_qty', null,
                                'counted_by', null, 'counted_at', null);
    end if;
    insert into public.prep_ticks (org_id, plan_id, sub_recipe_id, done, ticked_by_email)
    values (plan_org, p_plan, p_sub_recipe, p_done, auth.jwt() ->> 'email')
    on conflict (plan_id, sub_recipe_id) do nothing
    returning version into saved;
    if saved is null then
      -- Another tablet got there between the read and the insert.
      select id, done, version, ticked_by_email, ticked_at into cur
        from public.prep_ticks where plan_id = p_plan and sub_recipe_id = p_sub_recipe;
    else
      return jsonb_build_object('status', 'SAVED', 'version', saved);
    end if;
  end if;

  if cur.done = p_done then
    return jsonb_build_object('status', 'SAVED', 'version', cur.version);
  end if;
  if cur.version <> p_base_version then
    -- Same shape as a count's conflict, so one device queue handles both:
    -- the figure is 1 for done and 0 for not done.
    return jsonb_build_object('status', 'CONFLICT', 'version', cur.version,
      'counted_qty', case when cur.done then 1 else 0 end,
      'counted_by', cur.ticked_by_email, 'counted_at', cur.ticked_at);
  end if;

  update public.prep_ticks
     set done = p_done, version = version + 1, ticked_by_email = auth.jwt() ->> 'email', ticked_at = now()
   where id = cur.id
  returning version into saved;
  return jsonb_build_object('status', 'SAVED', 'version', saved);
end;
$$;
revoke all on function public.record_prep_tick(uuid, uuid, boolean, integer) from public, anon;
grant execute on function public.record_prep_tick(uuid, uuid, boolean, integer) to authenticated;
