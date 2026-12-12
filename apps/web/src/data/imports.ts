// ---------------------------------------------------------------------------
// Imports remembered, so they can be undone (AI-001, 0182)
// ---------------------------------------------------------------------------
// The database stamps who imported and when, and takes each record's
// fingerprint itself; the client only says which records the import made.
// What undo may remove is decided by the database too: see undo_import().
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type ImportedKind = "PRODUCT" | "SUB_RECIPE" | "RECIPE";

export interface ImportBatch {
  id: string;
  sourceName: string | null;
  createdByEmail: string | null;
  createdAt: string;
  undoneAt: string | null;
  undoneByEmail: string | null;
  items: number;
  undoReport: UndoReport | null;
}

export interface UndoReport {
  removed: number;
  kept: { kind: ImportedKind; name: string; reason: string }[];
}

export async function startImport(sourceName: string): Promise<string> {
  const db = requireSupabase();
  const { data: org, error: orgError } = await db.rpc("auth_default_org_id");
  if (orgError) fail("startImport/org", orgError);
  const { data, error } = await db.from("import_batches")
    .insert({ org_id: org, source_name: sourceName }).select("id").single();
  if (error) fail("startImport", error);
  return (data as { id: string }).id;
}

export async function recordImported(batchId: string, kind: ImportedKind, recordId: string): Promise<void> {
  const { error } = await requireSupabase().from("import_batch_items")
    .insert({ batch_id: batchId, record_kind: kind, record_id: recordId });
  if (error) fail("recordImported", error);
}

export async function fetchImports(limit = 5): Promise<ImportBatch[]> {
  const { data, error } = await requireSupabase().from("import_batches")
    .select("id, source_name, created_by_email, created_at, undone_at, undone_by_email, undo_report, import_batch_items(count)")
    .order("created_at", { ascending: false }).limit(limit);
  if (error) fail("fetchImports", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, sourceName: r.source_name, createdByEmail: r.created_by_email, createdAt: r.created_at,
    undoneAt: r.undone_at, undoneByEmail: r.undone_by_email,
    items: Number(r.import_batch_items?.[0]?.count ?? 0),
    undoReport: r.undo_report ?? null,
  }));
}

export async function undoImport(batchId: string): Promise<UndoReport> {
  const { data, error } = await requireSupabase().rpc("undo_import", { p_batch: batchId });
  if (error) fail("undoImport", error);
  return data as UndoReport;
}
