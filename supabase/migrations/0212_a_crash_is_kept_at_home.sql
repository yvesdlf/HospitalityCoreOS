-- ---------------------------------------------------------------------------
-- PLT-009: a crash is recorded in the venue's own database
-- ---------------------------------------------------------------------------
-- Error tracking needed somewhere to send crashes. An outside service (Sentry
-- or similar) would receive them, which makes it a processor of venue data,
-- so yves chose to keep them in the venue's own database, as the design.
--
-- client_errors is where the browser's crash reports go:
--   * already scrubbed by the browser (no emails, tokens, long numbers), and
--     capped in length here as well, so a careless caller cannot store a page;
--   * append-only: a crash report is evidence, and nobody edits evidence;
--   * written only as yourself, into a venue you belong to;
--   * read only by the venue's administrators (ADMIN section);
--   * at most 30 a person in ten minutes. A crash loop writes thirty rows,
--     not a million. Past that the insert is refused and the browser drops it;
--   * kept 30 days, then swept nightly. A crash older than that is fixed or
--     forgotten, and either way it is not worth holding.
-- ---------------------------------------------------------------------------

create table if not exists public.client_errors (
  id uuid primary key default uuid_generate_v4(),
  org_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  message text not null check (char_length(message) <= 500),
  where_seen text not null check (char_length(where_seen) <= 200),
  correlation_id text check (char_length(correlation_id) <= 64),
  path text check (char_length(path) <= 200),
  app_version text check (char_length(app_version) <= 40)
);
create index if not exists idx_client_errors_org on public.client_errors(org_id, occurred_at desc);
create index if not exists idx_client_errors_user on public.client_errors(user_id, occurred_at desc);

drop trigger if exists client_errors_set_org on public.client_errors;
create trigger client_errors_set_org before insert on public.client_errors
  for each row execute function public.set_org_id();

create or replace function public.client_errors_throttle()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Recorded as now and as the caller, whatever was sent.
  new.occurred_at := now();
  new.user_id := auth.uid();
  if (select count(*) from public.client_errors e
       where e.user_id = new.user_id and e.occurred_at > now() - interval '10 minutes') >= 30 then
    raise exception 'too many crash reports from this person in ten minutes' using errcode = '54000';
  end if;
  return new;
end;
$$;

drop trigger if exists client_errors_throttle on public.client_errors;
create trigger client_errors_throttle before insert on public.client_errors
  for each row execute function public.client_errors_throttle();

alter table public.client_errors enable row level security;

drop policy if exists client_errors_insert on public.client_errors;
create policy client_errors_insert on public.client_errors for insert to authenticated
  with check (org_id in (select public.auth_org_ids()) and user_id = auth.uid());

drop policy if exists client_errors_read on public.client_errors;
create policy client_errors_read on public.client_errors for select to authenticated
  using (public.can_read_section('ADMIN', org_id));

revoke all on public.client_errors from anon, authenticated;
grant insert (org_id, message, where_seen, correlation_id, path, app_version) on public.client_errors to authenticated;
grant select on public.client_errors to authenticated;

create or replace function public.sweep_client_errors()
returns integer
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.client_errors where occurred_at < now() - interval '30 days' returning 1
  )
  select count(*)::int from gone;
$$;
revoke execute on function public.sweep_client_errors() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('sweep-client-errors');
exception when others then
  null;
end $$;
select cron.schedule('sweep-client-errors', '17 3 * * *', $job$ select public.sweep_client_errors() $job$);
