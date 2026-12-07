/**
 * Structured logging and correlation IDs for Edge Functions (PLT-009).
 * Plain Web APIs only, so it runs in Deno and is unit-tested in Node.
 */
export const CORRELATION_HEADER = "x-correlation-id";
const ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

type Handler = (req: Request, ctx: { correlationId: string; log: Logger }) => Promise<Response> | Response;
export type Logger = (level: "info" | "warn" | "error", message: string, fields?: Record<string, unknown>) => void;

export function withObservability(
  fn: string,
  handler: Handler,
  sink: (line: string) => void = console.log,
) {
  return async (req: Request): Promise<Response> => {
    const incoming = req.headers.get(CORRELATION_HEADER);
    // Accept the caller's ID only if it is well-formed, so logs cannot be injected into.
    const correlationId = incoming && ID_PATTERN.test(incoming) ? incoming : crypto.randomUUID();
    const log: Logger = (level, message, fields = {}) =>
      sink(JSON.stringify({ ts: new Date().toISOString(), level, fn, correlationId, message, ...fields }));
    const started = Date.now();
    let res: Response;
    try {
      res = await handler(req, { correlationId, log });
    } catch (error) {
      log("error", error instanceof Error ? error.message : String(error));
      // Never leak internals to the caller: the correlation ID is enough to find the log line.
      res = Response.json({ error: "internal_error", correlationId }, { status: 500 });
    }
    log("info", "request", { method: req.method, status: res.status, ms: Date.now() - started });
    const headers = new Headers(res.headers);
    headers.set(CORRELATION_HEADER, correlationId);
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  };
}
