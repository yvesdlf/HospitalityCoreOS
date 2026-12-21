// ---------------------------------------------------------------------------
// AI-002: ask through the venue's own AI links, falling back in order
// ---------------------------------------------------------------------------
// The links and their order are the appointed administrator's (0282, 0284).
// Each one is tried in turn until one answers. A link that runs on the
// server is called through `ai-venue`, so its key never reaches the browser.
// A local model (Ollama) is called from here, because only this machine can
// reach it.
//
// The ledger is the database's. A server call claims and records itself. A
// browser call claims before it asks and records after, through the same two
// functions, so a local model's calls are on the same audit (AI-007).
//
// Pure apart from the deps passed in, so the order and the bookkeeping are
// tested without a network.
// ---------------------------------------------------------------------------

import { AiError, type AiRequest, type AiResponse } from "./types";

export interface VenueRoute {
  linkId: string; provider: string; name: string; model: string | null;
  baseUrl: string | null; hasKey: boolean; runsIn: "BROWSER" | "SERVER";
}

export interface VenueDeps {
  routes: () => Promise<VenueRoute[]>;
  server: (route: VenueRoute, request: AiRequest) => Promise<AiResponse>;
  browser: (route: VenueRoute, request: AiRequest) => Promise<AiResponse>;
  claim: (route: VenueRoute) => Promise<string>;
  record: (claim: string, outcome: "OK" | "PROVIDER_ERROR" | "NETWORK_ERROR", answer: AiResponse | null) => Promise<void>;
}

export interface Attempt { link: string; outcome: "OK" | "FAILED"; reason?: string }

export interface VenueAnswer extends AiResponse { link: string; attempts: Attempt[] }

export async function askVenue(request: AiRequest, deps: VenueDeps): Promise<VenueAnswer> {
  const routes = await deps.routes();
  if (routes.length === 0) {
    throw new AiError("no-key", "This venue has no AI link turned on. An appointed administrator adds one under Administration > Connections.");
  }
  const attempts: Attempt[] = [];
  for (const route of routes) {
    if (request.signal?.aborted) break;
    try {
      let answer: AiResponse;
      if (route.runsIn === "SERVER") {
        answer = await deps.server(route, request);
      } else {
        const claim = await deps.claim(route);
        try {
          answer = await deps.browser(route, request);
        } catch (e) {
          await deps.record(claim, e instanceof AiError && e.kind !== "network" ? "PROVIDER_ERROR" : "NETWORK_ERROR", null).catch(() => {});
          throw e;
        }
        await deps.record(claim, "OK", answer);
      }
      attempts.push({ link: route.name, outcome: "OK" });
      return { ...answer, link: route.name, attempts };
    } catch (e) {
      attempts.push({ link: route.name, outcome: "FAILED", reason: e instanceof Error ? e.message : String(e) });
    }
  }
  throw new AiError("unknown", `None of the venue's AI links answered: ${attempts.map((a) => `${a.link} (${a.reason})`).join("; ")}.`);
}
