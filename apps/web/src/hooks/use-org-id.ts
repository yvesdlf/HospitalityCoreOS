// The venue in force: the store's active venue, or, if the store has none
// (a session restored while the auth server refused /user, seen on the
// local stack), the database's own default for the caller. The database
// decides either way; this only saves a screen from rendering nothing.
import { useEffect, useState } from "react";
import { useAuthStore } from "@/stores/auth-store";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export function useOrgId(): string | null {
  const active = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [fallback, setFallback] = useState<string | null>(null);
  useEffect(() => {
    if (active || !isSupabaseConfigured) return;
    let live = true;
    void supabase!.rpc("auth_default_org_id").then(({ data }) => { if (live && data) setFallback(data as string); });
    return () => { live = false; };
  }, [active]);
  return active ?? fallback;
}
