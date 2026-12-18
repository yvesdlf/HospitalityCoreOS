// ---------------------------------------------------------------------------
// PLT-009: one id per request, from the browser to the database and back
// ---------------------------------------------------------------------------
// Every call the app makes to Supabase carries an `x-correlation-id`.
// PostgREST passes request headers to Postgres (request.headers), and the AI
// proxy echoes the id and writes it into its own log lines. When a screen
// fails, the crash report names the id of the last request that failed, so
// "it broke at about ten past three" becomes one line in each log.
//
// The id is random and says nothing about who asked or what for.
// ---------------------------------------------------------------------------

export const CORRELATION_HEADER = "x-correlation-id";

let lastFailed: { id: string; status: number; at: string } | null = null;

export function newCorrelationId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** The last request that came back with an error status, or null. */
export function lastFailedRequest(): Readonly<{ id: string; status: number; at: string }> | null {
  return lastFailed;
}

/** A fetch that stamps each request with a fresh id and remembers the last one that failed. */
export function correlatedFetch(inner: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const id = newCorrelationId();
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    if (!headers.has(CORRELATION_HEADER)) headers.set(CORRELATION_HEADER, id);
    const sent = headers.get(CORRELATION_HEADER)!;
    const res = await inner(input, { ...init, headers });
    if (res.status >= 400) lastFailed = { id: sent, status: res.status, at: new Date().toISOString() };
    return res;
  };
}

/** For tests. */
export function resetCorrelation(): void {
  lastFailed = null;
}
