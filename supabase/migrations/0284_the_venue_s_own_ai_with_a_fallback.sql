-- ---------------------------------------------------------------------------
-- AI-002 and AI-007: calling the AI the venue entered, with a fallback, and
-- recording who asked
-- ---------------------------------------------------------------------------
-- 0282 gave the appointed administrator a place to enter AI links (Anthropic,
-- OpenAI, a local Ollama, other). This is the way to use them.
--
--   ai_routes(org)        what a member may ask through, in fallback order.
--                         No credential is ever returned. A local model's
--                         address is returned, because only the browser can
--                         reach a model on the venue's own machine: a cloud
--                         function's "localhost" is itself.
--   start_venue_ai_call   writes the attempt to ai_usage before the call,
--                         stamped with the person who asked (AI-007: "every
--                         action logged with the human").
--   record_venue_ai_call  writes the outcome as a second row. ai_usage is a
--                         ledger (no update grant), and the claim and its
--                         outcome are both kept.
--
-- Fallback order: links' settings.priority (lower first), then oldest first.
-- Decided on yves's behalf: the appointed administrator sets the order. The
-- open decision "default provider and fallback order" (ai SPEC) is the venue's.
--
-- Who may ask: chefs, admins and owners of the venue. A viewer reads, and
-- asking an AI to draft a recipe is writing.
-- ---------------------------------------------------------------------------

alter table public.ai_usage add column if not exists connection_id uuid references public.integration_connections (id) on delete set null;
-- The outcome row points at its claim; one outcome per claim.
alter table public.ai_usage add column if not exists outcome_of uuid references public.ai_usage (id) on delete cascade;
create unique index if not exists ai_usage_one_outcome on public.ai_usage (outcome_of) where outcome_of is not null;

create or replace function public.ai_may_ask(p_org uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.organization_members m
                  where m.organization_id = p_org and m.user_id = auth.uid() and m.role in ('OWNER', 'ADMIN', 'CHEF'))
     and not public.auth_mfa_pending(p_org);
$$;

create or replace function public.ai_routes(p_org uuid)
returns table (link_id uuid, provider text, name text, model text, base_url text, has_key boolean, runs_in text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.provider, c.name, c.settings ->> 'model',
         case when c.provider = 'AI_OLLAMA' then c.settings ->> 'base_url' end,
         c.secret_id is not null,
         case when c.provider = 'AI_OLLAMA' then 'BROWSER' else 'SERVER' end
    from public.integration_connections c
   where c.org_id = p_org and c.active and c.provider like 'AI\_%'
     and public.ai_may_ask(p_org)
   order by coalesce((c.settings ->> 'priority')::int, 100), c.created_at;
$$;
revoke all on function public.ai_routes(uuid) from public, anon;
grant execute on function public.ai_routes(uuid) to authenticated, service_role;

create or replace function public.start_venue_ai_call(p_link uuid, p_task text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare c record; row_id uuid;
begin
  select * into c from public.integration_connections where id = p_link;
  if c.id is null or not c.active or c.provider not like 'AI\_%' or not public.ai_may_ask(c.org_id) then
    raise exception 'that AI link is not available to you' using errcode = 'insufficient_privilege';
  end if;
  insert into public.ai_usage (org_id, key_source, provider_id, model, task, outcome, requested_by_email, connection_id)
  values (c.org_id, 'VENUE', c.provider, c.settings ->> 'model', left(p_task, 80), 'CLAIMED', auth.jwt() ->> 'email', c.id)
  returning id into row_id;
  return row_id;
end $$;
revoke all on function public.start_venue_ai_call(uuid, text) from public, anon;
grant execute on function public.start_venue_ai_call(uuid, text) to authenticated;

create or replace function public.record_venue_ai_call(p_claim uuid, p_model text, p_input integer, p_output integer, p_outcome text)
returns void language plpgsql security definer set search_path = '' as $$
declare claim record;
begin
  select * into claim from public.ai_usage where id = p_claim and key_source = 'VENUE' and outcome = 'CLAIMED';
  if claim.id is null
     or lower(coalesce(claim.requested_by_email, '')) <> lower(coalesce(auth.jwt() ->> 'email', ''))
     or claim.org_id not in (select public.auth_org_ids()) then
    raise exception 'there is no such AI call of yours to record against' using errcode = 'insufficient_privilege';
  end if;
  if p_outcome not in ('OK', 'PROVIDER_ERROR', 'NETWORK_ERROR', 'FELL_BACK') then
    raise exception 'unknown outcome %', p_outcome using errcode = 'check_violation';
  end if;
  if exists (select 1 from public.ai_usage u where u.outcome_of = p_claim) then
    raise exception 'that call already has an outcome' using errcode = 'check_violation';
  end if;
  insert into public.ai_usage (org_id, key_source, provider_id, model, task, input_tokens, output_tokens,
                               outcome, outcome_of, requested_by_email, connection_id)
  values (claim.org_id, 'VENUE', claim.provider_id, coalesce(p_model, claim.model), claim.task,
          -- greatest() ignores a null, so unknown would become zero.
          case when p_input is not null then greatest(p_input, 0) end,
          case when p_output is not null then greatest(p_output, 0) end, p_outcome, p_claim,
          claim.requested_by_email, claim.connection_id);
end $$;
revoke all on function public.record_venue_ai_call(uuid, text, integer, integer, text) from public, anon;
grant execute on function public.record_venue_ai_call(uuid, text, integer, integer, text) to authenticated;
