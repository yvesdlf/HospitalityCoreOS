-- ---------------------------------------------------------------------------
-- merge_products asks who is merging
-- ---------------------------------------------------------------------------
-- merge_products (0011, rewritten in 0103) is security definer, so it reads
-- and writes past row-level security. That is deliberate: it repoints the
-- stock ledger, which nobody may update directly. But its only check was
--
--   if not exists (select 1 from public.products where id = p_survivor)
--
-- and inside a definer function that query sees every venue's products. The
-- section guard on products lets a non-member through, leaving them to RLS,
-- which the definer had already bypassed. So any signed-in account that
-- knew two product ids could merge another venue's products and delete the
-- loser. Reproduced from outside the demo venue before this fix.
--
-- AGENTS §1: "is this person allowed *here*". The body is not rewritten (its
-- ledger list is what matters and 0103 is where it is reasoned about). It is
-- renamed, closed to callers, and called from a function that checks:
--   every product named exists and belongs to one venue;
--   the caller can edit Recipes & costing in that venue.
-- Jobs with no signed-in person (no auth.uid()) are not asked, as every
-- other guard here does.
-- ---------------------------------------------------------------------------

alter function public.merge_products(uuid, uuid[]) rename to merge_products_unchecked;
revoke execute on function public.merge_products_unchecked(uuid, uuid[]) from public, anon, authenticated;

create function public.merge_products(p_survivor uuid, p_losers uuid[])
returns table (recipe_lines_moved int, sub_recipe_lines_moved int, products_removed int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  venue uuid;
begin
  select p.org_id into venue from public.products p where p.id = p_survivor;
  if venue is null then
    raise exception 'survivor % not found or not writable', p_survivor
      using errcode = 'insufficient_privilege';
  end if;

  if coalesce(array_length(p_losers, 1), 0) = 0
     or (select count(*) from public.products p
          where p.id = any(p_losers) and p.org_id = venue)
        <> (select count(distinct l) from unnest(p_losers) l) then
    raise exception 'every product merged must exist and belong to the same venue as the one it is merged into'
      using errcode = 'insufficient_privilege';
  end if;

  if auth.uid() is not null and not public.can_write_section('RECIPES', venue) then
    raise exception 'you do not have edit access to Recipes & costing in that venue'
      using errcode = 'insufficient_privilege';
  end if;

  return query select * from public.merge_products_unchecked(p_survivor, p_losers);
end
$$;

revoke execute on function public.merge_products(uuid, uuid[]) from public, anon;
grant execute on function public.merge_products(uuid, uuid[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The same mistake, twice more: the platform AI allowance
-- ---------------------------------------------------------------------------
-- claim_ai_call takes the venue as an argument and checked nothing about the
-- caller; record_ai_usage takes a claim id and charged the claim's venue.
-- ai-proxy passes the caller's own venue, and says why it must ("an org id
-- taken from the body would let anybody spend anybody's"), but both are
-- callable directly with the caller's token. So anybody signed in could use
-- up another venue's monthly allowance, or write charged usage onto its
-- bill. Same shape of fix: renamed, closed, and wrapped in the question.
-- ---------------------------------------------------------------------------

alter function public.claim_ai_call(uuid, text, text) rename to claim_ai_call_unchecked;
revoke execute on function public.claim_ai_call_unchecked(uuid, text, text) from public, anon, authenticated;

create function public.claim_ai_call(p_org uuid, p_provider text, p_task text)
returns table (claim_id uuid, allowed boolean, reason text)
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- `not in` over a set holding a null is null, never true, and lets the
  -- call through: written as a positive question instead.
  if auth.uid() is not null
     and not exists (select 1 from public.auth_org_ids() o where o = p_org) then
    raise exception 'not a member of that venue' using errcode = 'insufficient_privilege';
  end if;
  return query select * from public.claim_ai_call_unchecked(p_org, p_provider, p_task);
end
$$;
revoke execute on function public.claim_ai_call(uuid, text, text) from public, anon;
grant execute on function public.claim_ai_call(uuid, text, text) to authenticated, service_role;

alter function public.record_ai_usage(uuid, text, integer, integer, text) rename to record_ai_usage_unchecked;
revoke execute on function public.record_ai_usage_unchecked(uuid, text, integer, integer, text) from public, anon, authenticated;

-- Only the person who made the claim records against it: a claim id is not
-- a secret, and the usage it records is money.
create function public.record_ai_usage(p_claim uuid, p_model text, p_input integer, p_output integer, p_outcome text default 'OK')
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not exists (
       select 1 from public.ai_usage u
        where u.id = p_claim
          and u.org_id in (select public.auth_org_ids())
          and lower(coalesce(u.requested_by_email, '')) = lower(coalesce(auth.jwt() ->> 'email', ''))) then
    raise exception 'there is no such AI call to record against' using errcode = 'insufficient_privilege';
  end if;
  perform public.record_ai_usage_unchecked(p_claim, p_model, p_input, p_output, p_outcome);
end
$$;
revoke execute on function public.record_ai_usage(uuid, text, integer, integer, text) from public, anon;
grant execute on function public.record_ai_usage(uuid, text, integer, integer, text) to authenticated, service_role;

-- The storage drain is the timer's job: it reads the service key and sends
-- deletions. Nothing in the app calls it, so nobody signed in needs to.
revoke execute on function public.drain_storage_deletions() from public, anon, authenticated;
