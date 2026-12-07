import { withObservability } from "../_shared/observability.ts";

// Liveness probe; also the reference for wrapping every function in withObservability.
Deno.serve(withObservability("health", () => Response.json({ ok: true })));
