// When the allergen matrix was last issued, and which dishes changed since
// (ALG-006, 0186). The database decides both; who issued it is stamped there.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface MatrixState {
  lastIssuedAt: string | null;
  lastIssuedBy: string | null;
  changedSinceIssue: string[];
}

async function orgId(): Promise<string> {
  const { data, error } = await requireSupabase().rpc("auth_default_org_id");
  if (error) fail("allergenMatrix/org", error);
  return data as string;
}

export async function fetchMatrixState(): Promise<MatrixState> {
  const { data, error } = await requireSupabase().rpc("allergen_matrix_state", { p_org: await orgId() });
  if (error) fail("fetchMatrixState", error);
  const s = data as any;
  return {
    lastIssuedAt: s?.last_issued_at ?? null,
    lastIssuedBy: s?.last_issued_by ?? null,
    changedSinceIssue: s?.changed_since_issue ?? [],
  };
}

export async function markMatrixIssued(): Promise<void> {
  const { error } = await requireSupabase().from("allergen_matrix_issues").insert({ org_id: await orgId() });
  if (error) fail("markMatrixIssued", error);
}
