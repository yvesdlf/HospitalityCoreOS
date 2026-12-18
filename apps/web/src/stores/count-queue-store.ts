// ---------------------------------------------------------------------------
// Writes made on this device, on their way to the database (ADR 0001)
// ---------------------------------------------------------------------------
// One queue per kind of write: stock counts (PLT-007, INV-002) and prep
// ticks at the station (PRO-002). Every count goes through here, online or not, so there is one path and the
// offline case is not the untested one. A count is written to the device
// first, then sent; it leaves the device when the database has answered.
//
// Kept per venue and per person. On a shared tablet the next person to sign
// in neither sees nor sends somebody else's counts: theirs wait for them.
// Sign-out keeps a person's unsent counts (they may be the only copy of an
// hour on the shelves) and removes the cached count sheets, which can be
// fetched again.
// ---------------------------------------------------------------------------

import { create } from "zustand";
import {
  enqueue, flush, settle,
  type CountConflict, type CountRefusal, type PendingCount,
} from "@/engine/offline-sync";
import { sendCount } from "@/data/stocktake";
import { sendPrepTick } from "@/data/prep-ticks";
import type { SendAnswer } from "@/engine/offline-sync";
import { kvDeletePrefix, kvGet, kvSet, deviceStorageAvailable } from "@/lib/offline/kv";

interface Kept {
  pending: PendingCount[];
  conflicts: CountConflict[];
  refusals: CountRefusal[];
}

interface CountQueueState extends Kept {
  owner: string | null;
  /** Versions the database has confirmed since the sheet was fetched. */
  versions: Record<string, number>;
  sending: boolean;
  /** Why the last send stopped early: usually no connection. */
  stopped: string | null;
  /** Bumped whenever a send finishes, so a screen knows to re-read the sheet. */
  settledAt: number;
  /** False where nothing written here survives a reload. */
  durable: boolean;
  /** A write to the device failed; the count is not safe until this clears. */
  storageError: string | null;

  load: (orgId: string, userId: string) => Promise<void>;
  record: (lineId: string, qty: number | null, baseVersion: number) => Promise<void>;
  send: () => Promise<void>;
  useMine: (c: CountConflict) => Promise<void>;
  keepTheirs: (c: CountConflict) => Promise<void>;
  dismissRefusal: (r: CountRefusal) => Promise<void>;
}

export const sheetCacheKey = (owner: string, id: string) => `count-sheet.${owner}.${id}`;
export const listCacheKey = (owner: string) => `count-sheet.${owner}._list`;

const RETRY_MS = 20_000;

function makeQueue(kind: string, sendOne: (p: PendingCount) => Promise<SendAnswer>) {
// Asked to send while a send was in flight (the connection came back while
// the last attempt was still failing): go again as soon as it finishes.
let again = false;
let retry: ReturnType<typeof setTimeout> | null = null;
const keptKey = (owner: string) => `${kind}.${owner}`;

const store = create<CountQueueState>((set, get) => {
  async function persist(): Promise<void> {
    const { owner, pending, conflicts, refusals } = get();
    if (!owner) return;
    try {
      await kvSet(keptKey(owner), { pending, conflicts, refusals } satisfies Kept);
      set({ storageError: null });
    } catch (err) {
      set({ storageError: err instanceof Error ? err.message : String(err) });
    }
  }

  return {
    owner: null, pending: [], conflicts: [], refusals: [], versions: {},
    sending: false, stopped: null, durable: true, storageError: null, settledAt: 0,

    load: async (orgId, userId) => {
      const owner = `${orgId}.${userId}`;
      if (get().owner === owner) return;
      const kept = (await kvGet<Kept>(keptKey(owner)).catch(() => undefined)) ?? { pending: [], conflicts: [], refusals: [] };
      set({ owner, ...kept, versions: {}, stopped: null, durable: await deviceStorageAvailable() });
      void get().send();
    },

    record: async (lineId, qty, baseVersion) => {
      const known = get().versions[lineId];
      set((s) => ({ pending: enqueue(s.pending, { lineId, qty, baseVersion: Math.max(known ?? 0, baseVersion) }, new Date().toISOString()) }));
      await persist();
      await get().send();
    },

    send: async () => {
      const { owner, pending, sending } = get();
      if (sending) { again = true; return; }
      if (!owner || pending.length === 0) return;
      again = false;
      if (retry) { clearTimeout(retry); retry = null; }
      set({ sending: true });
      try {
        const result = await flush(pending, sendOne);
        set((s) => {
          const versions = { ...s.versions };
          for (const v of result.saved) versions[v.lineId] = v.version;
          for (const c of result.conflicts) versions[c.lineId] = c.version;
          const touched = new Set([...result.conflicts, ...result.refused].map((x) => x.lineId));
          return {
            pending: settle(s.pending, result),
            versions,
            conflicts: [...s.conflicts.filter((c) => !touched.has(c.lineId)), ...result.conflicts],
            refusals: [...s.refusals.filter((r) => !touched.has(r.lineId)), ...result.refused],
            stopped: result.stopped,
            settledAt: Date.now(),
          };
        });
        await persist();
      } finally {
        set({ sending: false });
      }
      const after = get();
      if (after.pending.length === 0) return;
      // Typed while that send was in flight, or the connection came back
      // during it: send now rather than at the next reconnect.
      if (again || !after.stopped) { void after.send(); return; }
      // Stopped without an answer about the count (no network, a sign-in
      // being refreshed, a server error). The browser's online event is not
      // the only way a connection comes back, so try again on a timer too.
      retry = setTimeout(() => void get().send(), RETRY_MS);
    },

    // "Use mine" is an ordinary count against the version the conflict
    // reported, so it too is refused if the line moved again meanwhile.
    useMine: async (c) => {
      set((s) => ({ conflicts: s.conflicts.filter((x) => x.lineId !== c.lineId), versions: { ...s.versions, [c.lineId]: c.version } }));
      await get().record(c.lineId, c.mine, c.version);
    },

    keepTheirs: async (c) => {
      set((s) => ({ conflicts: s.conflicts.filter((x) => x.lineId !== c.lineId), versions: { ...s.versions, [c.lineId]: c.version } }));
      await persist();
    },

    dismissRefusal: async (r) => {
      set((s) => ({ refusals: s.refusals.filter((x) => x.lineId !== r.lineId) }));
      await persist();
    },
  };
});

if (typeof window !== "undefined") {
  window.addEventListener("online", () => void store.getState().send());
}
return store;
}

export const useCountQueue = makeQueue("counts", sendCount);
/** Prep ticks: the line id is "plan|preparation", and the figure 1 for done, 0 for not. */
export const usePrepTickQueue = makeQueue("prep-ticks", sendPrepTick);

/** At sign-out: cached sheets go, unsent writes stay for their owner. */
export async function forgetCountSheets(): Promise<void> {
  await kvDeletePrefix("count-sheet.").catch(() => undefined);
  await kvDeletePrefix("station-sheet.").catch(() => undefined);
  for (const q of [useCountQueue, usePrepTickQueue]) {
    q.setState({ owner: null, pending: [], conflicts: [], refusals: [], versions: {}, stopped: null });
  }
}
