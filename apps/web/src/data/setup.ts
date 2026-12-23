// The facts the first-run steps read (engine/setup-steps). Counts only: the
// steps need to know whether something exists, not what it is.
import { requireSupabase } from "@/lib/supabase";
import { currentOrgId, fail } from "./_shared";
import { fetchRecipeApprovers } from "./catalogue";
import type { SetupFacts } from "@/engine/setup-steps";

export async function fetchSetupFacts(): Promise<SetupFacts> {
  const db = requireSupabase();
  const org = await currentOrgId();
  // The column counted is named per table: organization_members has no id
  // (its key is the pair), and asking for one was a 400 that made every
  // dashboard visit end without set-up steps, silently.
  const count = async (table: string, filter: (q: any) => any, column = "id") => {
    const { count: n, error } = await filter(db.from(table).select(column, { count: "exact", head: true }));
    if (error) fail(`fetchSetupFacts ${table}`, error);
    return n ?? 0;
  };
  const [orgRow, units, members, invites, products, recipes, approver] = await Promise.all([
    db.from("organizations").select("name, currency_code, nutrition_reference_code").eq("id", org).single(),
    count("business_units", (q) => q.eq("org_id", org).eq("active", true)),
    count("organization_members", (q) => q.eq("organization_id", org), "user_id"),
    count("organization_invitations", (q) => q.eq("organization_id", org).is("accepted_at", null).is("revoked_at", null)),
    count("products", (q) => q.eq("org_id", org)),
    count("recipes", (q) => q.eq("org_id", org)),
    // The same answer the recipe status card uses (0160), so the two agree.
    fetchRecipeApprovers().catch(() => ({ approverEmail: null, deputyEmail: null })),
  ]);
  if (orgRow.error) fail("fetchSetupFacts organizations", orgRow.error);
  return {
    venueName: orgRow.data?.name ?? "Your venue",
    currency: orgRow.data?.currency_code ?? "EUR",
    nutritionReference: orgRow.data?.nutrition_reference_code ?? "EU_FIC",
    unitCount: units, memberCount: members, pendingInvites: invites,
    productCount: products, recipeCount: recipes,
    kitchenApproverEmail: approver.approverEmail ?? null,
  };
}
