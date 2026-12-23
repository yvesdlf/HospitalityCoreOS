// Where the room board snapshot lives on this device (HSK-002). localStorage,
// as allergen-snapshot-storage.ts and for the same reason: the offline layer
// is PLT-007's decision, and this part survives either choice. Keyed by venue
// and person, and removed at sign-out.
import { parseBoardSnapshot, type BoardSnapshot } from "@/engine/board-snapshot";

const PREFIX = "hcos.board-snapshot.";
// With the database out of reach at start-up the venue list cannot be read,
// so the page asks for the venue this person last had open on this device.
const LAST = "hcos.board-snapshot-last.";

export function saveBoardSnapshot(s: BoardSnapshot): void {
  try {
    localStorage.setItem(`${PREFIX}${s.orgId}.${s.userId}`, JSON.stringify(s));
    localStorage.setItem(LAST + s.userId, s.orgId);
  }
  catch { /* storage full or disabled: the offline banner will say there is nothing saved, which is true */ }
}

export function loadBoardSnapshot(orgId: string | null, userId: string, venueDay: string): BoardSnapshot | null {
  try {
    const org = orgId ?? localStorage.getItem(LAST + userId);
    if (!org) return null;
    return parseBoardSnapshot(localStorage.getItem(`${PREFIX}${org}.${userId}`), { orgId: org, userId, venueDay });
  }
  catch { return null; }
}

export function clearBoardSnapshots(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX) || k?.startsWith(LAST)) localStorage.removeItem(k);
    }
  } catch { /* nothing to clear */ }
}
