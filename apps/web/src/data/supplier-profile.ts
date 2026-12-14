// Supplier contacts and documents (SUP-001, 0216).
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface SupplierContact {
  id: string;
  supplierId: string;
  name: string;
  role: string | null;
  email: string | null;
  phone: string | null;
  isPrimary: boolean;
}

const contactFromRow = (r: any): SupplierContact => ({
  id: r.id, supplierId: r.supplier_id, name: r.name, role: r.role ?? null,
  email: r.email ?? null, phone: r.phone ?? null, isPrimary: !!r.is_primary,
});

export async function fetchSupplierContacts(supplierId: string): Promise<SupplierContact[]> {
  const { data, error } = await requireSupabase()
    .from("supplier_contacts").select("*").eq("supplier_id", supplierId)
    .order("is_primary", { ascending: false }).order("name");
  if (error) fail("fetchSupplierContacts", error);
  return (data ?? []).map(contactFromRow);
}

export async function addSupplierContact(c: Omit<SupplierContact, "id">): Promise<SupplierContact> {
  const { data, error } = await requireSupabase().from("supplier_contacts").insert({
    supplier_id: c.supplierId, name: c.name, role: c.role, email: c.email, phone: c.phone, is_primary: c.isPrimary,
  }).select("*").single();
  if (error) fail("addSupplierContact", error);
  return contactFromRow(data);
}

/**
 * Make one contact the primary. The old primary is cleared first: the
 * database allows one primary per supplier, and setting the new one first
 * would be refused.
 */
export async function makePrimaryContact(supplierId: string, contactId: string): Promise<void> {
  const db = requireSupabase();
  const { error: e1 } = await db.from("supplier_contacts").update({ is_primary: false })
    .eq("supplier_id", supplierId).eq("is_primary", true);
  if (e1) fail("makePrimaryContact", e1);
  const { error: e2 } = await db.from("supplier_contacts").update({ is_primary: true }).eq("id", contactId);
  if (e2) fail("makePrimaryContact", e2);
}

export async function deleteSupplierContact(id: string): Promise<void> {
  const { error } = await requireSupabase().from("supplier_contacts").delete().eq("id", id);
  if (error) fail("deleteSupplierContact", error);
}

export async function addSupplierCertificate(input: {
  supplierId: string; kind: string; reference: string | null; issuedOn: string | null; expiresOn: string | null;
}): Promise<void> {
  const { error } = await requireSupabase().from("supplier_certificates").insert({
    supplier_id: input.supplierId, kind: input.kind, reference: input.reference,
    issued_on: input.issuedOn, expires_on: input.expiresOn,
  });
  if (error) fail("addSupplierCertificate", error);
}

export async function deleteSupplierCertificate(id: string): Promise<void> {
  const { error } = await requireSupabase().from("supplier_certificates").delete().eq("id", id);
  if (error) fail("deleteSupplierCertificate", error);
}
