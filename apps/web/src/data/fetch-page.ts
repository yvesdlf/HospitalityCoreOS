// The page is fetched by the fetch-page function: a browser cannot read
// another site's page, and the function refuses internal addresses.
import { requireSupabase } from "@/lib/supabase";

export async function fetchPage(url: string): Promise<{ url: string; html: string }> {
  const { data, error } = await requireSupabase().functions.invoke("fetch-page", { body: { url } });
  if (error) {
    const detail = await (error as any).context?.json?.().catch(() => null);
    throw new Error(detail?.error ?? error.message);
  }
  return data as { url: string; html: string };
}
