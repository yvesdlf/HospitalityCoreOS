// An asset's manuals and certificates (AST-004, 0196). The bucket is private:
// a document opens through a link signed for the caller's own session, for
// five minutes, so a forwarded link stops working and somebody without
// maintenance access never gets one.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import { signedFileUrl } from "./people";

export type AssetDocumentKind = "MANUAL" | "CERTIFICATE" | "SERVICE_REPORT" | "WARRANTY" | "OTHER";

export const DOCUMENT_KIND_LABEL: Record<AssetDocumentKind, string> = {
  MANUAL: "Manual", CERTIFICATE: "Certificate", SERVICE_REPORT: "Service report", WARRANTY: "Warranty", OTHER: "Other",
};

export interface AssetDocument {
  id: string; kind: AssetDocumentKind; title: string; objectPath: string; fileName: string;
  expiresOn: string | null; uploadedByEmail: string | null; uploadedAt: string;
}

export async function fetchAssetDocuments(assetId: string): Promise<AssetDocument[]> {
  const { data, error } = await requireSupabase().from("asset_documents")
    .select("*").eq("asset_id", assetId).order("uploaded_at", { ascending: false });
  if (error) fail("fetchAssetDocuments", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, kind: r.kind, title: r.title, objectPath: r.object_path, fileName: r.file_name,
    expiresOn: r.expires_on ?? null, uploadedByEmail: r.uploaded_by_email ?? null, uploadedAt: r.uploaded_at,
  }));
}

/** A file name safe as one path segment; the original is kept on the row. */
export function storedName(fileName: string, stamp: number): string {
  const clean = fileName.normalize("NFKD").replace(/[^\w.-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  return `${stamp}-${clean || "document"}`;
}

export async function uploadAssetDocument(input: {
  assetId: string; kind: AssetDocumentKind; title: string; expiresOn: string | null; file: File;
}): Promise<void> {
  const db = requireSupabase();
  const { data: asset, error: aErr } = await db.from("assets").select("org_id").eq("id", input.assetId).single();
  if (aErr) fail("uploadAssetDocument (asset)", aErr);
  const path = `${asset.org_id}/${input.assetId}/${storedName(input.file.name, Date.now())}`;
  const { error: upErr } = await db.storage.from("asset-documents").upload(path, input.file, { upsert: false });
  if (upErr) fail("uploadAssetDocument (file)", upErr);
  const { error } = await db.from("asset_documents").insert({
    asset_id: input.assetId, kind: input.kind, title: input.title.trim(),
    object_path: path, file_name: input.file.name, mime_type: input.file.type || null,
    byte_size: input.file.size || null, expires_on: input.expiresOn,
  });
  if (error) fail("uploadAssetDocument", error);
}

export function assetDocumentUrl(d: AssetDocument): Promise<string> {
  return signedFileUrl("asset-documents", d.objectPath, 300);
}
