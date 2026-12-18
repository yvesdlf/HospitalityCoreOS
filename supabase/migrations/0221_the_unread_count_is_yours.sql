-- ---------------------------------------------------------------------------
-- NOT-002: an unread count everywhere, that respects what a person muted
-- ---------------------------------------------------------------------------
-- The inbox counted its own unread rows, on its own page. Nothing outside it
-- said there was anything waiting, which is the whole point of a count.
--
-- my_unread_notifications() answers for the signed-in person: unread rows
-- they can see (the notifications read policy decides which), less the kinds
-- they muted for the in-app channel in notification_preferences (0105). A
-- kind the venue marks always_deliver counts whatever the person chose:
-- muting "an escalated request" is not a way to stop being told about one.
--
-- Muted rows are still in the inbox. Muting quiets the count; it does not
-- hide the record.
-- ---------------------------------------------------------------------------

create or replace function public.muted_for_me(p_org uuid, p_kind public.notification_kind)
returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare pref record;
begin
  if coalesce((select r.always_deliver from public.notification_kind_rules r
                where r.org_id = p_org and r.kind = p_kind), false) then
    return false;
  end if;
  -- Most specific wins, as in wants_notification (0105).
  select n.enabled into pref
    from public.notification_preferences n
   where n.org_id = p_org and n.user_id = auth.uid()
     and (n.kind is null or n.kind = p_kind)
     and (n.channel_kind is null or n.channel_kind = 'IN_APP')
   order by (n.kind is not null)::int + (n.channel_kind is not null)::int desc
   limit 1;
  return coalesce(not pref.enabled, false);
end $$;
revoke all on function public.muted_for_me(uuid, public.notification_kind) from public, anon;
grant execute on function public.muted_for_me(uuid, public.notification_kind) to authenticated;

-- Invoker: the notifications policy, not this function, decides what is seen.
create or replace function public.my_unread_notifications()
returns integer
language sql stable security invoker set search_path = '' as $$
  select count(*)::integer
    from public.notifications n
   where n.read_at is null
     and not public.muted_for_me(n.org_id, n.kind);
$$;
revoke all on function public.my_unread_notifications() from public, anon;
grant execute on function public.my_unread_notifications() to authenticated;
