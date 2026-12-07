import { createClient } from "@supabase/supabase-js";
import { correlatedFetch } from "@/platform/observability";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Null until VITE_SUPABASE_* are set in apps/web/.env.local. */
export const supabase = url && key
  ? createClient(url, key, { global: { fetch: correlatedFetch() } })
  : null;
