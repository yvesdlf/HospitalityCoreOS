// ---------------------------------------------------------------------------
// Where the allergen snapshot lives on this device
// ---------------------------------------------------------------------------
// localStorage, not a sync library or a service worker: which offline layer
// the app gets is PLT-007's decision (an ADR), and under the iOS shell
// (PLT-008) the app itself is bundled. This is the part that survives either
// choice. A few hundred dishes of names and allergen ids is tens of
// kilobytes, well inside what every browser gives a site.
//
// Keyed by venue and person, and removed at sign-out, so a shared tablet
// never shows one venue's answers to another's staff.
// ---------------------------------------------------------------------------

import {
  parseAllergenSnapshot,
  type AllergenSnapshot,
} from "@/engine/allergen-snapshot";

const PREFIX = "hcos.allergen-snapshot.";
const LAST = "hcos.allergen-snapshot-last.";

/**
 * Whose catalogue is loaded, set by the auth store. Held here rather than read
 * from it because the auth store imports persistence, which saves the
 * snapshot, and the other direction would be a cycle.
 */
let owner: { orgId: string; userId: string } | null = null;

export function setSnapshotOwner(next: { orgId: string; userId: string } | null): void {
  owner = next;
}
export function getSnapshotOwner(): { orgId: string; userId: string } | null {
  return owner;
}

function key(orgId: string, userId: string): string {
  return `${PREFIX}${orgId}.${userId}`;
}

export function saveAllergenSnapshot(snapshot: AllergenSnapshot): void {
  try {
    localStorage.setItem(key(snapshot.orgId, snapshot.userId), JSON.stringify(snapshot));
    // With no connection at start-up the venue list cannot be fetched, so
    // the offline page has no active venue to ask for. It asks for the one
    // this person last had open on this device.
    localStorage.setItem(LAST + snapshot.userId, snapshot.orgId);
  } catch {
    // Storage full or disabled (private browsing). The live screens still
    // work; the offline page will say it has nothing, which is true.
  }
}

export function loadAllergenSnapshot(orgId: string | null, userId: string): AllergenSnapshot | null {
  try {
    const org = orgId ?? localStorage.getItem(LAST + userId);
    if (!org) return null;
    return parseAllergenSnapshot(localStorage.getItem(key(org, userId)), { orgId: org, userId });
  } catch {
    return null;
  }
}

/** Every snapshot on this device, for sign-out. */
export function clearAllergenSnapshots(): void {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k?.startsWith(PREFIX) || k?.startsWith(LAST)) localStorage.removeItem(k);
    }
  } catch {
    // Nothing to clear if storage cannot be read.
  }
}
