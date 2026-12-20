// ---------------------------------------------------------------------------
// DOC-001/002: documents filed on a supplier, product or recipe (0262)
// ---------------------------------------------------------------------------
// Who sees one is the database's answer: exactly whoever can see the record.
// The file goes up first and the row second, the order the trigger insists on.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail, currentOrgId } from "./_shared";
import { signedFileUrl } from "./people";

export type DocumentParent = "SUPPLIER" | "PRODUCT" | "RECIPE";
export type DocumentKind = "CERTIFICATE" | "SPECIFICATION" | "CONTRACT" | "INSURANCE" | "METHOD" | "OTHER";

export interface RecordDocument {
  id: string; kind: DocumentKind; title: string; fileName: string; objectPath: string;
  expiresOn: string | null; uploadedByEmail: string | null; uploadedAt: string;
  changedByEmail: string | null; changedAt: string | null;
}

export async function fetchRecordDocuments(parentType: DocumentParent, parentId: string): Promise<RecordDocument[]> {
  const { data, error } = await requireSupabase().from("documents").select("*")
    .eq("parent_type", parentType).eq("parent_id", parentId).order("uploaded_at", { ascending: false });
  if (error) fail("fetchRecordDocuments", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, kind: r.kind, title: r.title, fileName: r.file_name, objectPath: r.object_path,
    expiresOn: r.expires_on ?? null, uploadedByEmail: r.uploaded_by_email ?? null, uploadedAt: r.uploaded_at,
    changedByEmail: r.changed_by_email ?? null, changedAt: r.changed_at ?? null,
  }));
}

/**
 * Every document the caller can see, across suppliers, products and recipes,
 * with the name of the record it is on. The read policy already limits it to
 * records the caller can see, so this needs no filter of its own (0262).
 */
export interface DocumentRegisterRow extends RecordDocument {
  parentType: DocumentParent; parentId: string; parentName: string | null;
}

export async function fetchDocumentRegister(): Promise<DocumentRegisterRow[]> {
  const db = requireSupabase();
  const { data, error } = await db.from("documents").select("*").order("expires_on", { ascending: true, nullsFirst: false });
  if (error) fail("fetchDocumentRegister", error);
  const rows = (data ?? []) as any[];
  const ids = (t: string) => [...new Set(rows.filter((r) => r.parent_type === t).map((r) => r.parent_id))];
  const names = new Map<string, string>();
  for (const [t, table] of [["SUPPLIER", "suppliers"], ["PRODUCT", "products"], ["RECIPE", "recipes"]] as const) {
    const want = ids(t);
    if (want.length === 0) continue;
    const { data: named } = await db.from(table).select("id, name").in("id", want);
    for (const n of (named ?? []) as any[]) names.set(n.id, n.name);
  }
  return rows.map((r) => ({
    id: r.id, kind: r.kind, title: r.title, fileName: r.file_name, objectPath: r.object_path,
    expiresOn: r.expires_on ?? null, uploadedByEmail: r.uploaded_by_email ?? null, uploadedAt: r.uploaded_at,
    changedByEmail: r.changed_by_email ?? null, changedAt: r.changed_at ?? null,
    parentType: r.parent_type, parentId: r.parent_id, parentName: names.get(r.parent_id) ?? null,
  }));
}

export async function fileRecordDocument(input: {
  parentType: DocumentParent; parentId: string; file: File;
  kind: DocumentKind; title: string; expiresOn: string | null;
}): Promise<void> {
  const db = requireSupabase();
  const org = await currentOrgId();
  const dot = input.file.name.lastIndexOf(".");
  const ext = dot > 0 ? input.file.name.slice(dot).toLowerCase() : "";
  const path = `${org}/${input.parentType}/${input.parentId}/${crypto.randomUUID()}${ext}`;
  const { error: up } = await db.storage.from("documents").upload(path, input.file, { upsert: false, contentType: input.file.type });
  if (up) fail(`fileRecordDocument (${input.file.name})`, up);
  const { error } = await db.from("documents").insert({
    parent_type: input.parentType, parent_id: input.parentId, kind: input.kind, title: input.title.trim(),
    object_path: path, file_name: input.file.name, mime_type: input.file.type || null,
    byte_size: input.file.size || null, expires_on: input.expiresOn,
  });
  if (error) fail(`fileRecordDocument (${input.file.name})`, error);
}

/** Title, kind and expiry only; the database asks for the executive chef and stamps the change. */
export async function updateRecordDocument(id: string, changes: { title?: string; kind?: DocumentKind; expiresOn?: string | null }): Promise<void> {
  const row: Record<string, unknown> = {};
  if (changes.title !== undefined) row.title = changes.title;
  if (changes.kind !== undefined) row.kind = changes.kind;
  if (changes.expiresOn !== undefined) row.expires_on = changes.expiresOn;
  const { error } = await requireSupabase().from("documents").update(row).eq("id", id);
  if (error) fail("updateRecordDocument", error);
}

export const recordDocumentUrl = (d: RecordDocument) => signedFileUrl("documents", d.objectPath);
