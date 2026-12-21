-- ---------------------------------------------------------------------------
-- IAM-009/010: everyone takes a second step; afterwards a passkey stands in
-- ---------------------------------------------------------------------------
-- yves (2026-12-20): "after the set-up, initial two-step authentication,
-- email confirmation etc, and the other log in after be with biometrics ie
-- face recognition or finger scan".
--
-- 1. Email confirmation is Supabase Auth's (config.toml, the hosted switch):
--    an unconfirmed account cannot sign in at all, and cannot register a
--    passkey either.
-- 2. The second step is now asked of every member, not only owners and
--    admins (0204 left cooks, chefs and viewers alone). The venue's deadline
--    stays as it was, thirty days from creation and able to be brought
--    forward, so a deploy locks nobody out; the app asks for it at the first
--    sign-in regardless.
-- 3. A passkey (face, fingerprint or the device PIN; WebAuthn) counts as the
--    second step. Supabase Auth issues a passkey sign-in as aal1 with an amr
--    entry of method 'passkey' (seen on the local stack, gotrue v2.192.0), so
--    the rule reads the amr rather than the level, on the same thirty-day
--    cycle as a code.
--
-- The trap in (3): Supabase Auth lets any signed-in session register a
-- passkey, a password-only one included. Counting every passkey would let a
-- stolen password register its own and never meet the code. So a passkey
-- counts only once the person vouched for it from a session that had taken
-- the second step (trust_passkey, aal2 only, within ten minutes of it being
-- made), and a passkey sign-in counts only while every passkey the person
-- has is vouched for. The token does not say which passkey was used, so one
-- unvouched passkey makes all of them stop counting, which is the right way
-- round: it is exactly what an intruder's passkey would look like.
--
-- Known limit: Supabase Auth asks for user verification as "preferred". A
-- phone or laptop always checks the face, finger or PIN; a bare security key
-- may only be touched. Such a key is something you have, not two things.
-- ---------------------------------------------------------------------------

create table if not exists public.trusted_passkeys (
  passkey_id  uuid primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  trusted_at  timestamptz not null default now()
);
alter table public.trusted_passkeys enable row level security;
revoke all on public.trusted_passkeys from anon, authenticated;
grant select on public.trusted_passkeys to authenticated;
drop policy if exists trusted_passkeys_own on public.trusted_passkeys;
create policy trusted_passkeys_own on public.trusted_passkeys
  for select to authenticated using (user_id = auth.uid());

create or replace function public.trust_passkey(p_passkey uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'confirm your sign-in with your authenticator code first, then add face or fingerprint'
      using errcode = '42501';
  end if;
  if not exists (select 1 from auth.webauthn_credentials c
                  where c.id = p_passkey and c.user_id = auth.uid()
                    and c.created_at > now() - interval '10 minutes') then
    raise exception 'that passkey is not one you have just added'
      using errcode = '42501', hint = 'Add it again from this screen.';
  end if;
  insert into public.trusted_passkeys (passkey_id, user_id) values (p_passkey, auth.uid())
  on conflict (passkey_id) do nothing;
end;
$$;
revoke all on function public.trust_passkey(uuid) from public, anon;
grant execute on function public.trust_passkey(uuid) to authenticated;

/*
 * True when this session signed in with a passkey within thirty days, the
 * person has at least one, and every one they have was vouched for.
 */
create or replace function public.auth_passkey_second_step()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and exists (
       select 1 from jsonb_array_elements(
                case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
        where a ->> 'method' = 'passkey'
          and (a ->> 'timestamp') ~ '^[0-9]+$'
          and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '30 days')
     and exists (select 1 from auth.webauthn_credentials c where c.user_id = auth.uid())
     and not exists (
       select 1 from auth.webauthn_credentials c
        where c.user_id = auth.uid()
          and not exists (select 1 from public.trusted_passkeys t where t.passkey_id = c.id and t.user_id = c.user_id));
$$;
revoke all on function public.auth_passkey_second_step() from public, anon;
grant execute on function public.auth_passkey_second_step() to authenticated;

-- 0204's body, with the role filter gone and the passkey accepted.
create or replace function public.auth_mfa_pending(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
     and (coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2'
          or not exists (
            select 1 from jsonb_array_elements(
                     case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
             where a ->> 'method' in ('totp', 'phone', 'webauthn', 'mfa/totp', 'mfa/phone', 'mfa/webauthn')
               and (a ->> 'timestamp') ~ '^[0-9]+$'
               and to_timestamp((a ->> 'timestamp')::bigint) > now() - interval '30 days'))
     and not public.auth_passkey_second_step()
     and exists (
       select 1 from public.organization_members m
         join public.organizations o on o.id = m.organization_id
        where m.user_id = auth.uid()
          and m.organization_id = p_org
          and o.mfa_required_from <= now());
$$;
grant execute on function public.auth_mfa_pending(uuid) to authenticated;

-- `required` is now true for every member; the screen reads it to say so.
create or replace function public.my_mfa_requirement(p_org uuid)
returns table (required boolean, required_from timestamptz, pending boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select true,
         o.mfa_required_from,
         public.auth_mfa_pending(p_org)
    from public.organization_members m
    join public.organizations o on o.id = m.organization_id
   where m.user_id = auth.uid() and m.organization_id = p_org;
$$;
grant execute on function public.my_mfa_requirement(uuid) to authenticated;
