// ---------------------------------------------------------------------------
// The venue's own AI links, wired to supabase (see engine/ai/venue.ts)
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { openAiCompatibleProvider } from "@/engine/ai/providers";
import { AiError, type AiRequest, type AiResponse } from "@/engine/ai/types";
import type { VenueDeps, VenueRoute } from "@/engine/ai/venue";

export function venueDeps(orgId: string, task: string): VenueDeps {
  const db = requireSupabase();
  return {
    routes: async () => {
      const { data, error } = await db.rpc("ai_routes", { p_org: orgId });
      if (error) throw new AiError("unknown", error.message);
      return ((data ?? []) as any[]).map((r): VenueRoute => ({
        linkId: r.link_id, provider: r.provider, name: r.name, model: r.model ?? null,
        baseUrl: r.base_url ?? null, hasKey: !!r.has_key, runsIn: r.runs_in,
      }));
    },
    server: async (route: VenueRoute, request: AiRequest): Promise<AiResponse> => {
      // Images are not sent to the server path yet; the request says so
      // rather than sending a prompt about nothing.
      const messages = request.messages.map((m) => ({
        role: m.role,
        text: m.images?.length ? `${m.text}\n\n[An image was attached and not sent.]` : m.text,
      }));
      const { data, error } = await db.functions.invoke("ai-venue", {
        body: { linkId: route.linkId, task, system: request.system, messages, json: request.json,
                maxTokens: request.maxTokens, temperature: request.temperature },
      });
      if (error) {
        const detail = await (error as any).context?.json?.().catch(() => null);
        throw new AiError("unknown", detail?.error ?? error.message);
      }
      return { text: data.text, model: data.model, inputTokens: data.inputTokens ?? null, outputTokens: data.outputTokens ?? null };
    },
    browser: async (route: VenueRoute, request: AiRequest) => {
      if (!route.baseUrl || !route.model) throw new AiError("no-key", `${route.name} needs an address and a model.`);
      try {
        // Ollama speaks the OpenAI dialect under /v1 and ignores the key.
        return await openAiCompatibleProvider.send(request, { apiKey: "local", model: route.model, baseUrl: `${route.baseUrl}/v1` });
      } catch (e) {
        if (e instanceof AiError) throw e;
        throw new AiError("network", `Could not reach ${route.name} at ${route.baseUrl}. Is it running on this machine?`);
      }
    },
    claim: async (route) => {
      const { data, error } = await db.rpc("start_venue_ai_call", { p_link: route.linkId, p_task: task });
      if (error) throw new AiError("unknown", error.message);
      return data as string;
    },
    record: async (claim, outcome, answer) => {
      const { error } = await db.rpc("record_venue_ai_call", {
        p_claim: claim, p_model: answer?.model ?? null, p_input: answer?.inputTokens ?? null,
        p_output: answer?.outputTokens ?? null, p_outcome: outcome,
      });
      if (error) throw new AiError("unknown", error.message);
    },
  };
}
