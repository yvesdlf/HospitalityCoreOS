// ---------------------------------------------------------------------------
// The unread count shown in the navigation (NOT-002)
// ---------------------------------------------------------------------------
// Fetched on sign-in, every minute after, and whenever something marks a
// message read, so the badge and the inbox do not disagree for long.
// ---------------------------------------------------------------------------
import { create } from "zustand";
import { fetchMyUnreadCount } from "@/data/notification-prefs";
import { isSupabaseConfigured } from "@/lib/supabase";

interface UnreadState {
  count: number;
  refresh: () => Promise<void>;
}

export const useUnreadStore = create<UnreadState>((set) => ({
  count: 0,
  refresh: async () => {
    if (!isSupabaseConfigured) return;
    try {
      set({ count: await fetchMyUnreadCount() });
    } catch {
      // A badge that cannot be fetched shows nothing rather than a wrong number.
      set({ count: 0 });
    }
  },
}));
