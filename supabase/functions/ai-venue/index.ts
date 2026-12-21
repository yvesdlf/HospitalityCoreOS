// ---------------------------------------------------------------------------
// One call through one of the venue's own AI links (AI-002)
// ---------------------------------------------------------------------------
// The appointed administrator enters the venue's AI links under
// Administration > Connections (0282). Their keys are in the vault and only
// the service role can read them, so a call that needs a key is made here.
// The browser never sees the key.
//
// One link per call. The fallback walks the venue's links in order and lives
// in the app (engine/ai/venue.ts), because a local model can only be reached
// from the browser and so must be able to sit anywhere in that order.
//
// The attempt is claimed as the caller before the provider is called, and
// its outcome is recorded afterwards, also as the caller. That is AI-007:
// every call is on the ledger with the person who asked. The provider's own
// error text is never forwarded, because it can echo the request and with it
// the key.
// ---------------------------------------------------------------------------

import { createClient } from "jsr:@supabase/supabase-js@2";

type Msg = { role: "user" | "assistant"; text: string; images?: string[] };
interface Req { linkId: string; task?: string; system?: string; messages: Msg[]; json?: boolean; maxTokens?: number; temperature?: number }

// Photos come as data URLs, already shrunk by the app (lib/recipe-source).
const MAX_IMAGES = 4;
function split(dataUrl: string) {
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,(.+)$/);
  return m ? { mime: m[1], data: m[2] } : null;
}
const anthropicContent = (m: Msg) => !m.images?.length ? m.text : [
  { type: "text", text: m.text },
  ...m.images.slice(0, MAX_IMAGES).map(split).filter(Boolean).map((i) => ({ type: "image", source: { type: "base64", media_type: i!.mime, data: i!.data } })),
];
const openAiContent = (m: Msg) => !m.images?.length ? m.text : [
  { type: "text", text: m.text },
  ...m.images.slice(0, MAX_IMAGES).filter((u) => split(u)).map((url) => ({ type: "image_url", image_url: { url } })),
];

const DEFAULT_MODEL: Record<string, string | undefined> = { AI_ANTHROPIC: "claude-sonnet-5-5" };

function reply(body: unknown, status = 200, cid?: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", "access-control-allow-origin": "*", ...(cid ? { "x-correlation-id": cid } : {}) },
  });
}

async function callProvider(provider: string, settings: Record<string, string>, key: string | null, r: Req) {
  const model = settings.model || DEFAULT_MODEL[provider];
  if (!model) throw Object.assign(new Error("this link has no model set"), { config: true });
  const maxTokens = Math.min(r.maxTokens ?? 1024, 8192);
  if (provider === "AI_ANTHROPIC") {
    if (!key) throw Object.assign(new Error("this link has no key"), { config: true });
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: maxTokens, temperature: r.temperature ?? 0.2,
        ...(r.system ? { system: r.system } : {}), messages: r.messages.map((m) => ({ role: m.role, content: anthropicContent(m) })) }),
    });
    if (!res.ok) throw Object.assign(new Error(`the provider refused the request (${res.status})`), { provider: true });
    const j = await res.json();
    return { text: String(j?.content?.[0]?.text ?? ""), model: j?.model ?? model, input: j?.usage?.input_tokens ?? null, output: j?.usage?.output_tokens ?? null };
  }
  // OpenAI and anything speaking its chat-completions dialect.
  const base = (provider === "AI_OPENAI" ? (settings.base_url || "https://api.openai.com/v1")
    : provider === "AI_OLLAMA" ? `${settings.base_url}/v1` : settings.base_url || "").replace(/\/$/, "");
  if (!base) throw Object.assign(new Error("this link has no address"), { config: true });
  const messages = [...(r.system ? [{ role: "system", content: r.system }] : []), ...r.messages.map((m) => ({ role: m.role, content: openAiContent(m) }))];
  const res = await fetch(`${base}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key ? { authorization: `Bearer ${key}` } : {}) },
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: r.temperature ?? 0.2,
      ...(r.json ? { response_format: { type: "json_object" } } : {}),
      // A local thinking model spends the allowance thinking otherwise.
      // Only Ollama is sent this: OpenAI rejects "none".
      ...(provider === "AI_OLLAMA" ? { reasoning_effort: "none" } : {}) }),
  });
  if (!res.ok) throw Object.assign(new Error(`the provider refused the request (${res.status})`), { provider: true });
  const j = await res.json();
  return { text: String(j?.choices?.[0]?.message?.content ?? "").trim(), model: j?.model ?? model,
    input: j?.usage?.prompt_tokens ?? null, output: j?.usage?.completion_tokens ?? null };
}

Deno.serve(async (req) => {
  const cid = req.headers.get("x-correlation-id") ?? crypto.randomUUID();
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "authorization, content-type, x-correlation-id, apikey, x-client-info" } });
  }
  if (req.method !== "POST") return reply({ error: "POST only" }, 405, cid);
  const auth = req.headers.get("authorization");
  if (!auth) return reply({ error: "not signed in" }, 401, cid);
  const body = (await req.json().catch(() => null)) as Req | null;
  if (!body?.linkId || !Array.isArray(body.messages) || body.messages.length === 0) return reply({ error: "linkId and messages are required" }, 400, cid);

  const url = Deno.env.get("SUPABASE_URL")!;
  const asCaller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { authorization: auth, "x-correlation-id": cid } } });
  const asService = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  // The claim is the permission check: the database refuses a link that is
  // not active, not AI, not in the caller's venue, or a caller who may not ask.
  const { data: claim, error: claimError } = await asCaller.rpc("start_venue_ai_call", { p_link: body.linkId, p_task: body.task ?? null });
  if (claimError || !claim) return reply({ error: claimError?.message ?? "refused" }, 403, cid);

  const { data: link } = await asService.from("integration_connections").select("provider, settings").eq("id", body.linkId).single();
  const { data: key } = await asService.rpc("integration_secret", { p_connection: body.linkId });
  const record = (model: string | null, input: number | null, output: number | null, outcome: string) =>
    asCaller.rpc("record_venue_ai_call", { p_claim: claim, p_model: model, p_input: input, p_output: output, p_outcome: outcome });

  try {
    const a = await callProvider(link!.provider, (link!.settings ?? {}) as Record<string, string>, (key as string | null) ?? null, body);
    if (!a.text) { await record(a.model, a.input, a.output, "PROVIDER_ERROR"); return reply({ error: "the provider returned an empty answer" }, 502, cid); }
    await record(a.model, a.input, a.output, "OK");
    return reply({ text: a.text, model: a.model, inputTokens: a.input, outputTokens: a.output }, 200, cid);
  } catch (e) {
    const err = e as Error & { config?: boolean; provider?: boolean };
    await record(null, null, null, err.provider || err.config ? "PROVIDER_ERROR" : "NETWORK_ERROR");
    console.error(`[ai-venue ${cid}] ${link?.provider}: ${err.config ? err.message : err.provider ? "provider error" : "unreachable"}`);
    return reply({ error: err.config || err.provider ? err.message : "could not reach the provider" }, err.config ? 422 : 502, cid);
  }
});
