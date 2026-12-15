// ---------------------------------------------------------------------------
// PLT-007: the offline queue, and what happens to each write when it is sent
// ---------------------------------------------------------------------------
// docs/adr/0001-offline-sync.md says why it is this shape. In short: a write
// made without a connection is kept on the device as an intent ("line X is
// 8, as of version 2"), and sent through the same database function as a
// write made online, so the database still judges it. Nothing is merged on
// the device and nothing is forced on the server.
//
// Pure: storage and the network are passed in, so the tests drive every
// outcome without a browser.
// ---------------------------------------------------------------------------

export interface PendingCount {
  lineId: string;
  /** null clears the count: "nobody reached this shelf", not zero. */
  qty: number | null;
  /** The version the person was looking at when they first changed this line. */
  baseVersion: number;
  queuedAt: string;
}

export interface CountConflict {
  lineId: string;
  mine: number | null;
  theirs: number | null;
  theirsBy: string | null;
  theirsAt: string | null;
  /** The version to send "use mine" against. */
  version: number;
}

export interface CountRefusal {
  lineId: string;
  mine: number | null;
  reason: string;
}

export type SendAnswer =
  | { status: "SAVED"; version: number }
  | { status: "CONFLICT"; version: number; counted_qty: number | string | null; counted_by: string | null; counted_at: string | null };

/**
 * Thrown by a transport when the database itself answered no: a closed count,
 * no permission, no such line. Sending it again would get the same answer,
 * so it leaves the queue and becomes a notice.
 *
 * Anything else (no network, an expired sign-in after hours offline, a
 * server error, a timeout) is not an answer about the count, so the count
 * stays queued. Keeping is the default; dropping needs a definite no.
 */
export class Refused extends Error {
  readonly refused = true;
}

function isRefused(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { refused?: unknown }).refused === true;
}

export interface FlushResult {
  saved: { lineId: string; qty: number | null; version: number; sent: PendingCount }[];
  conflicts: CountConflict[];
  refused: CountRefusal[];
  /** What was sent and answered, so settle() can take exactly those out. */
  answered: PendingCount[];
  /** Why sending stopped early, if it did; everything unanswered is kept. */
  stopped: string | null;
}

/**
 * Sends the queue in order and stops at the first error that is not the
 * database's answer, keeping that item and everything after it.
 */
export async function flush(
  queue: PendingCount[],
  send: (p: PendingCount) => Promise<SendAnswer>,
): Promise<FlushResult> {
  const out: FlushResult = { saved: [], conflicts: [], refused: [], answered: [], stopped: null };
  for (const p of queue) {
    let answer: SendAnswer;
    try {
      answer = await send(p);
    } catch (err) {
      if (isRefused(err)) {
        out.refused.push({ lineId: p.lineId, mine: p.qty, reason: (err as Error).message });
        out.answered.push(p);
        continue;
      }
      out.stopped = err instanceof Error ? err.message : String(err);
      return out;
    }
    out.answered.push(p);
    if (answer.status === "SAVED") {
      out.saved.push({ lineId: p.lineId, qty: p.qty, version: answer.version, sent: p });
    } else {
      out.conflicts.push({
        lineId: p.lineId, mine: p.qty,
        theirs: answer.counted_qty === null ? null : Number(answer.counted_qty),
        theirsBy: answer.counted_by, theirsAt: answer.counted_at, version: answer.version,
      });
    }
  }
  return out;
}

/**
 * The queue after a flush, given the queue as it is now.
 *
 * The person may have typed while the send was in flight, so the queue is
 * not replaced with what the flush had left: an entry comes out only if it
 * is still exactly what was sent. A line re-typed meanwhile stays, and if
 * the earlier figure was saved, its version moves to the one just saved, or
 * the person's second change would conflict with their own first.
 */
export function settle(current: PendingCount[], result: FlushResult): PendingCount[] {
  const same = (a: PendingCount, b: PendingCount) =>
    a.lineId === b.lineId && a.qty === b.qty && a.baseVersion === b.baseVersion && a.queuedAt === b.queuedAt;
  return current
    .filter((p) => !result.answered.some((a) => same(a, p)))
    .map((p) => {
      const saved = result.saved.find((s) => s.lineId === p.lineId);
      return saved ? { ...p, baseVersion: saved.version } : p;
    });
}

/**
 * Adds a change to the queue. A second change to the same line replaces the
 * first, but keeps the first one's version: the person's starting point is
 * what decides whether somebody else got there in between.
 */
export function enqueue(queue: PendingCount[], change: Omit<PendingCount, "queuedAt">, now: string): PendingCount[] {
  const earlier = queue.find((p) => p.lineId === change.lineId);
  const rest = queue.filter((p) => p.lineId !== change.lineId);
  return [...rest, { ...change, baseVersion: earlier?.baseVersion ?? change.baseVersion, queuedAt: now }];
}
