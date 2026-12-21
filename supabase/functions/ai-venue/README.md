# ai-venue

One call through one of the venue's own AI links, which the appointed administrator enters under
Administration > Connections (migration 0282). The key stays in the vault. Only this function, as
the service role, reads it.

The fallback across links happens in the app (`apps/web/src/engine/ai/venue.ts`). A local model such
as Ollama is called from the browser, because a cloud function cannot reach the venue's own machine.

Every call is claimed as the caller before the provider is called (`start_venue_ai_call`), and its
outcome is written afterwards (`record_venue_ai_call`). Both rows stay in `ai_usage` with the person
who asked.

```bash
supabase functions deploy ai-venue
```

It needs no secrets of its own.
