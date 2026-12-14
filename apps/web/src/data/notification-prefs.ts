// ---------------------------------------------------------------------------
// What reaches me (NOT-002): the unread count, and a person's own preferences
// ---------------------------------------------------------------------------
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export async function fetchMyUnreadCount(): Promise<number> {
  const { data, error } = await requireSupabase().rpc("my_unread_notifications");
  if (error) fail("fetchMyUnreadCount", error);
  return Number(data ?? 0);
}

/** Marks everything the caller can see as read. The read policy limits "everything". */
export async function markAllNotificationsRead(): Promise<void> {
  const db = requireSupabase();
  const { data: auth } = await db.auth.getUser();
  const { error } = await db.from("notifications")
    .update({ read_at: new Date().toISOString(), read_by: auth.user?.id ?? null })
    .is("read_at", null)
    .is("supplier_id", null);
  if (error) fail("markAllNotificationsRead", error);
}

export interface MyPreferences {
  /** Kinds muted in the app. */
  muted: Set<string>;
  /** Kinds the venue says always reach people; these cannot be muted. */
  alwaysDeliver: Set<string>;
  quietFrom: string | null;
  quietTo: string | null;
}

export async function fetchMyPreferences(): Promise<MyPreferences> {
  const db = requireSupabase();
  const { data: auth } = await db.auth.getUser();
  const uid = auth.user?.id;
  const [{ data: p, error: e1 }, { data: r, error: e2 }] = await Promise.all([
    db.from("notification_preferences").select("kind, channel_kind, enabled, quiet_from, quiet_to").eq("user_id", uid ?? ""),
    db.from("notification_kind_rules").select("kind, always_deliver"),
  ]);
  if (e1) fail("fetchMyPreferences", e1);
  if (e2) fail("fetchMyPreferences(rules)", e2);
  const blanket = (p ?? []).find((x: any) => x.kind === null && x.channel_kind === null);
  return {
    muted: new Set((p ?? []).filter((x: any) => x.kind && x.channel_kind === "IN_APP" && !x.enabled).map((x: any) => x.kind)),
    alwaysDeliver: new Set((r ?? []).filter((x: any) => x.always_deliver).map((x: any) => x.kind)),
    quietFrom: blanket?.quiet_from?.slice(0, 5) ?? null,
    quietTo: blanket?.quiet_to?.slice(0, 5) ?? null,
  };
}

/** One row per kind on the in-app channel; unmuting deletes it rather than storing "on". */
export async function setKindMuted(kind: string, muted: boolean): Promise<void> {
  const db = requireSupabase();
  const { data: auth } = await db.auth.getUser();
  const uid = auth.user!.id;
  const del = await db.from("notification_preferences").delete()
    .eq("user_id", uid).eq("kind", kind).eq("channel_kind", "IN_APP");
  if (del.error) fail("setKindMuted", del.error);
  if (muted) {
    const { error } = await db.from("notification_preferences")
      .insert({ user_id: uid, kind, channel_kind: "IN_APP", enabled: false });
    if (error) fail("setKindMuted", error);
  }
}

/** The person's own quiet hours: the blanket row (every kind, every channel). */
export async function setMyQuietHours(from: string | null, to: string | null): Promise<void> {
  const db = requireSupabase();
  const { data: auth } = await db.auth.getUser();
  const uid = auth.user!.id;
  const del = await db.from("notification_preferences").delete()
    .eq("user_id", uid).is("kind", null).is("channel_kind", null);
  if (del.error) fail("setMyQuietHours", del.error);
  if (from && to) {
    const { error } = await db.from("notification_preferences")
      .insert({ user_id: uid, enabled: true, quiet_from: from, quiet_to: to });
    if (error) fail("setMyQuietHours", error);
  }
}
