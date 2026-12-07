/**
 * Error tracking and correlation IDs (PLT-009).
 *
 * Every request to Supabase carries an `x-correlation-id` header, so a failure seen
 * in the browser can be matched to the Edge Function or API log line for the same
 * call. Errors go to Sentry when VITE_SENTRY_DSN is set; otherwise they are logged
 * as structured JSON to the console. The Sentry SDK is loaded only when a DSN exists.
 */
export const CORRELATION_HEADER = "x-correlation-id";

type Reporter = (error: unknown, context: Record<string, unknown>) => void;

let reporter: Reporter = (error, context) => {
  console.error(JSON.stringify({ level: "error", message: messageOf(error), ...context }));
};

export function newCorrelationId(): string {
  return crypto.randomUUID();
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function reportError(error: unknown, context: Record<string, unknown> = {}): void {
  try {
    reporter(error, context);
  } catch {
    // Reporting must never throw into the caller.
  }
}

/** A fetch that stamps each request with a correlation ID and reports network failures. */
export function correlatedFetch(base: typeof fetch = fetch): typeof fetch {
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    if (!headers.has(CORRELATION_HEADER)) headers.set(CORRELATION_HEADER, newCorrelationId());
    const correlationId = headers.get(CORRELATION_HEADER)!;
    try {
      const res = await base(input, { ...init, headers });
      if (res.status >= 500) {
        reportError(new Error(`HTTP ${res.status}`), { correlationId, url: urlOf(input) });
      }
      return res;
    } catch (error) {
      reportError(error, { correlationId, url: urlOf(input) });
      throw error;
    }
  };
}

function urlOf(input: RequestInfo | URL): string {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  return raw.split("?")[0]; // never log query strings: they can hold filters with personal data
}

export async function initErrorTracking(
  dsn: string | undefined = import.meta.env.VITE_SENTRY_DSN,
): Promise<void> {
  if (typeof window !== "undefined") {
    window.addEventListener("error", (e) => reportError(e.error ?? e.message, { source: "window" }));
    window.addEventListener("unhandledrejection", (e) => reportError(e.reason, { source: "promise" }));
  }
  if (!dsn) return;
  const Sentry = await import("@sentry/react");
  // Default Sentry settings send no IP addresses, cookies or user details.
  Sentry.init({ dsn, environment: import.meta.env.MODE });
  reporter = (error, context) => Sentry.captureException(error, { extra: context });
}

/** For tests only. */
export function setReporter(r: Reporter): void {
  reporter = r;
}
