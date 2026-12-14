// ---------------------------------------------------------------------------
// Where a crash goes — P0.4/P0.5 of docs/IMPLEMENTATION_CHECKLIST.md
// ---------------------------------------------------------------------------
// One function every crash passes through: the error boundary, uncaught
// errors and unhandled promise rejections. It writes to the console, keeps the
// last few in memory for the fallback screen, and hands each report to the
// sinks installed with `addErrorSink`.
//
// The sink is the venue's own database (lib/error-sinks.ts, 0212). The owner
// chose that as the design, not a stopgap: crashes stay in the system, and no
// outside service receives venue data (PLT-009, DECISIONS). The seam stays,
// because a sink is also how a test watches what was reported.
//
// What leaves this function must never carry the venue's figures or people:
// `scrub` drops email addresses, long digit runs (prices, phone numbers,
// account numbers) and bearer tokens before anything is kept or sent.
// ---------------------------------------------------------------------------

import { lastFailedRequest } from "./correlation";

export interface CrashReport {
  at: string;
  message: string;
  where: string;
  /** The id of the last request that failed before this, to find it in the server's logs (PLT-009). */
  correlationId: string | null;
}

const kept: CrashReport[] = [];

/** Somewhere a crash report goes. A sink never throws into the app. */
export type ErrorSink = (report: CrashReport) => void | Promise<void>;
const sinks: ErrorSink[] = [];

export function addErrorSink(sink: ErrorSink): () => void {
  sinks.push(sink);
  return () => {
    const i = sinks.indexOf(sink);
    if (i >= 0) sinks.splice(i, 1);
  };
}
const MAX_KEPT = 5;

export function scrub(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/\b(?:bearer|eyJ)[A-Za-z0-9._-]{10,}/gi, "[token]")
    .replace(/\d[\d.,]{5,}\d/g, "[number]");
}

export function reportError(error: unknown, where: string): CrashReport {
  const raw = error instanceof Error ? error.message : String(error);
  const report: CrashReport = {
    at: new Date().toISOString(),
    message: scrub(raw).slice(0, 500),
    where: scrub(where).slice(0, 200),
    correlationId: lastFailedRequest()?.id ?? null,
  };
  kept.unshift(report);
  kept.length = Math.min(kept.length, MAX_KEPT);
  console.error(`[ccos] ${report.where}: ${report.message}` +
    (report.correlationId ? ` (last failed request ${report.correlationId})` : ""));
  // A sink that fails is not reported: reporting the failure would call the
  // same sink again, and a crash in the crash reporter is how a tab locks up.
  for (const sink of sinks) {
    try {
      void Promise.resolve(sink(report)).catch(() => {});
    } catch {
      /* dropped */
    }
  }
  return report;
}

export function recentCrashes(): readonly CrashReport[] {
  return kept;
}

let installed = false;
/** Catch what no boundary sees: errors in handlers, timers and promises. */
export function installGlobalErrorHandlers(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e) => reportError(e.error ?? e.message, "window"));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason, "promise"));
}
