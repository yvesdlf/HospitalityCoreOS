// ---------------------------------------------------------------------------
// Where crash reports go: the venue's own database (PLT-009, 0212)
// ---------------------------------------------------------------------------
// The report is already scrubbed by error-reporting.ts. This adds the page it
// happened on (the path only: a query string can carry a search somebody
// typed) and writes it as the signed-in person. With nobody signed in there is
// no venue to file it under, so it stays in the console.
// ---------------------------------------------------------------------------

import type { SupabaseClient } from "@supabase/supabase-js";
import type { CrashReport, ErrorSink } from "./error-reporting";
import { scrub } from "./error-reporting";

export function databaseSink(client: SupabaseClient, location: () => string = () => window.location.pathname): ErrorSink {
  return async (report: CrashReport) => {
    const { data } = await client.auth.getSession();
    if (!data.session) return;
    await client.from("client_errors").insert({
      message: report.message,
      where_seen: report.where,
      correlation_id: report.correlationId,
      path: scrub(location()).slice(0, 200),
    });
  };
}
