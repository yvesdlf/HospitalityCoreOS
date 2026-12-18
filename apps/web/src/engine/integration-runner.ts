// ---------------------------------------------------------------------------
// INT-001: the one way an adapter is run
// ---------------------------------------------------------------------------
// An adapter knows its provider: how to pull, how to name an item so the same
// item is recognised next time, and how to apply one. Everything else — the
// run log, not applying an item twice, retrying what might work on a second
// try, parking what will not — is here, once, so no adapter gets it wrong in
// its own way.
//
// The run log is passed in (RunLog), so this file has no Supabase in it: the
// browser, an edge function and the tests all drive the same code. The real
// log is the functions in 0224, which hold the rules (one run at a time, a
// key applied once per connection, an outcome nobody chooses).
//
// No imports on purpose: an edge function runs this under Deno.
// ---------------------------------------------------------------------------

/** Thrown by an adapter for a failure worth trying again: a timeout, a 429, a 503. */
export class TransientError extends Error {
  readonly transient = true;
}

export interface Adapter<T> {
  readonly provider: string;
  /** Everything new since the last run. A failure here fails the whole run. */
  pull(): Promise<T[]>;
  /**
   * Names an item so the same item is the same key every time it is pulled.
   * The provider's own id where there is one; never a time it was fetched.
   */
  keyOf(item: T): string;
  /** Applies one item. Throw TransientError to be retried, anything else to be parked. */
  apply(item: T): Promise<void>;
  /** Turns a parked payload back into an item for a replay. */
  revive?(payload: unknown): T;
}

export interface QueuedLetter {
  id: string;
  key: string;
  payload: unknown;
  attempts: number;
}

export interface RunLog {
  start(retryOf?: string): Promise<string>;
  alreadyApplied(run: string, key: string): Promise<boolean>;
  /** Returns false if the key was already recorded (a duplicate). */
  record(run: string, key: string): Promise<boolean>;
  deadLetter(run: string, key: string, payload: unknown, error: string, attempts: number): Promise<void>;
  finish(run: string, error?: string): Promise<string>;
  queued(): Promise<QueuedLetter[]>;
}

export interface RunOptions {
  /** Tries per item, the first included. */
  maxAttempts?: number;
  /** Waits between tries; injected so tests do not sleep. */
  sleep?: (ms: number) => Promise<void>;
  /** Milliseconds before try n (1-based retry number). */
  backoff?: (retry: number) => number;
  retryOf?: string;
}

export interface RunSummary {
  runId: string;
  outcome: string;
  applied: number;
  skipped: number;
  parked: number;
  replayed: number;
  error?: string;
}

const defaultBackoff = (retry: number) => Math.min(30_000, 500 * 2 ** (retry - 1));

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isTransient(err: unknown): boolean {
  return err instanceof TransientError
    || (typeof err === "object" && err !== null && (err as { transient?: unknown }).transient === true);
}

/**
 * Runs an adapter once. Never throws for an item: every item ends applied,
 * skipped as already applied, or parked with its error. A failed pull ends
 * the run FAILED with the reason, which is what a person reads.
 */
export async function runAdapter<T>(adapter: Adapter<T>, log: RunLog, options: RunOptions = {}): Promise<RunSummary> {
  const maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const backoff = options.backoff ?? defaultBackoff;

  const runId = await log.start(options.retryOf);
  const summary: RunSummary = { runId, outcome: "", applied: 0, skipped: 0, parked: 0, replayed: 0 };

  async function attempt(item: T, key: string, priorAttempts: number): Promise<"applied" | "skipped" | "parked"> {
    if (await log.alreadyApplied(runId, key)) {
      // Recorded anyway, so the run log counts it as a duplicate. Without
      // this the database said "0 already there" for a file sent twice.
      await log.record(runId, key);
      return "skipped";
    }
    let tries = 0;
    for (;;) {
      tries += 1;
      try {
        await adapter.apply(item);
      } catch (err) {
        if (isTransient(err) && tries < maxAttempts) {
          await sleep(backoff(tries));
          continue;
        }
        await log.deadLetter(runId, key, item as unknown, message(err), priorAttempts + tries);
        return "parked";
      }
      // Recorded after applying: a crash in between re-applies on the next
      // run, which the apply side must tolerate (import_takings replaces a
      // file day). The reverse would lose the item for good.
      return (await log.record(runId, key)) ? "applied" : "skipped";
    }
  }

  // Whatever goes wrong from here (the run log itself failing, most likely),
  // the run is finished: a run left RUNNING refuses every later run of its
  // connection (0226 retires one after thirty minutes, as a backstop).
  try {
  // Letters a person requeued go first, so a fix is tried before new work.
  if (adapter.revive) {
    for (const letter of await log.queued()) {
      let item: T;
      try {
        item = adapter.revive(letter.payload);
      } catch (err) {
        await log.deadLetter(runId, letter.key, letter.payload, `cannot be read back: ${message(err)}`, letter.attempts + 1);
        summary.parked += 1;
        continue;
      }
      const result = await attempt(item, letter.key, letter.attempts);
      if (result === "applied") summary.replayed += 1;
      else if (result === "parked") summary.parked += 1;
      else summary.skipped += 1;
    }
  }

  let items: T[];
  try {
    items = await adapter.pull();
  } catch (err) {
    summary.error = message(err);
    summary.outcome = await log.finish(runId, summary.error);
    return summary;
  }

  const seen = new Set<string>();
  for (const item of items) {
    let key: string;
    try {
      key = adapter.keyOf(item);
      if (!key) throw new Error("the adapter gave this item no key");
    } catch (err) {
      // No key, no idempotency: park it under a key that says so.
      await log.deadLetter(runId, `unkeyed:${seen.size}:${Date.now()}`, item as unknown, message(err), 1);
      summary.parked += 1;
      continue;
    }
    // The same item twice in one pull is one item.
    if (seen.has(key)) { summary.skipped += 1; continue; }
    seen.add(key);
    const result = await attempt(item, key, 0);
    summary[result] += 1;
  }

  summary.outcome = await log.finish(runId);
  return summary;
  } catch (err) {
    summary.error = `stopped: ${message(err)}`;
    try {
      summary.outcome = await log.finish(runId, summary.error);
    } catch {
      // The log cannot be reached at all; the database's backstop closes it.
      summary.outcome = "UNFINISHED";
    }
    return summary;
  }
}

// ---------------------------------------------------------------------------
// An in-memory RunLog with 0224's rules, for tests and for a dry run.
// ---------------------------------------------------------------------------
export interface MemoryLetter extends QueuedLetter {
  run: string;
  error: string;
  status: "OPEN" | "QUEUED" | "REPLAYED" | "DISMISSED";
}

export class MemoryRunLog implements RunLog {
  runs: { id: string; status: string; retryOf?: string; error?: string; dead: number }[] = [];
  applied = new Map<string, string>();
  letters: MemoryLetter[] = [];

  async start(retryOf?: string) {
    if (this.runs.some((r) => r.status === "RUNNING")) throw new Error("this connection is already running");
    const id = `run-${this.runs.length + 1}`;
    this.runs.push({ id, status: "RUNNING", retryOf, dead: 0 });
    return id;
  }
  async alreadyApplied(_run: string, key: string) { return this.applied.has(key); }
  async record(run: string, key: string) {
    if (this.applied.has(key)) return false;
    this.applied.set(key, run);
    for (const l of this.letters) if (l.key === key && (l.status === "OPEN" || l.status === "QUEUED")) l.status = "REPLAYED";
    return true;
  }
  async deadLetter(run: string, key: string, payload: unknown, error: string, attempts: number) {
    for (const l of this.letters) if (l.key === key && (l.status === "OPEN" || l.status === "QUEUED")) l.status = "REPLAYED";
    this.letters.push({ id: `letter-${this.letters.length + 1}`, run, key, payload, error, attempts, status: "OPEN" });
    this.runs.find((r) => r.id === run)!.dead += 1;
  }
  async finish(run: string, error?: string) {
    const r = this.runs.find((x) => x.id === run)!;
    r.status = error ? "FAILED" : r.dead > 0 ? "PARTIAL" : "SUCCEEDED";
    r.error = error;
    return r.status;
  }
  async queued() { return this.letters.filter((l) => l.status === "QUEUED"); }
  requeue(key: string) {
    for (const l of this.letters) if (l.key === key && l.status === "OPEN") l.status = "QUEUED";
  }
}
