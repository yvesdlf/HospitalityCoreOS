// ---------------------------------------------------------------------------
// Allergens a venue adds beyond its regulatory list (0171, ALG-001)
// ---------------------------------------------------------------------------
import { requireSupabase } from "@/lib/supabase";
import { currentOrgId, fail } from "./_shared";

export interface CustomAllergen {
  id: string;
  code: string;
  name: string;
  note: string | null;
}

export async function fetchCustomAllergens(): Promise<CustomAllergen[]> {
  const { data, error } = await requireSupabase()
    .from("custom_allergens").select("id, code, name, note").order("name");
  if (error) fail("fetchCustomAllergens", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, code: r.code, name: r.name, note: r.note ?? null,
  }));
}

/**
 * The code is made from the name. The database tidies it again, and refuses
 * one that is a regulatory allergen under another spelling: a venue's own
 * "Dairy" would be a second, unofficial definition of milk.
 */
export function codeForAllergenName(name: string): string {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

export async function addCustomAllergen(name: string, note?: string | null): Promise<CustomAllergen> {
  const org = await currentOrgId();
  const { data, error } = await requireSupabase()
    .from("custom_allergens")
    .insert({ org_id: org, code: codeForAllergenName(name), name: name.trim(), note: note ?? null })
    .select("id, code, name, note")
    .single();
  if (error) fail("addCustomAllergen", error);
  return { id: data.id, code: data.code, name: data.name, note: data.note ?? null };
}
