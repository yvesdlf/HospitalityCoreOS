// ---------------------------------------------------------------------------
// The documents kept with one asset (AST-004)
// ---------------------------------------------------------------------------
// Nothing here deletes: last year's certificate is the evidence the asset
// was covered last year. A renewal is uploaded beside it, and the newest
// expiry of each kind is the one the owner is chased about.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PermissionGate } from "@/components/shared/permission-gate";
import {
  assetDocumentUrl, DOCUMENT_KIND_LABEL, fetchAssetDocuments, uploadAssetDocument,
  type AssetDocument, type AssetDocumentKind,
} from "@/data/asset-documents";
import { venueToday } from "@/lib/today";

export function AssetDocuments({ assetId }: { assetId: string }) {
  const [docs, setDocs] = useState<AssetDocument[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<AssetDocumentKind>("CERTIFICATE");
  const [title, setTitle] = useState("");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setDocs(await fetchAssetDocuments(assetId)); }
    catch (err) { toast.error("Could not load the documents", { description: err instanceof Error ? err.message : String(err) }); }
  }, [assetId]);
  useEffect(() => { void load(); }, [load]);

  const today = venueToday();
  // The newest expiry of each kind is the live one; older ones are history.
  const live = new Map<string, string>();
  for (const d of docs) if (d.expiresOn && (!live.has(d.kind) || d.expiresOn > live.get(d.kind)!)) live.set(d.kind, d.expiresOn);

  return (
    <section aria-labelledby="asset-docs" className="space-y-3" data-testid="asset-documents">
      <h2 id="asset-docs" className="text-sm font-medium">Documents</h2>
      {docs.length === 0 ? (
        <p className="text-sm text-muted-foreground">No manuals or certificates kept with it yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm">
          {docs.map((d) => {
            const superseded = d.expiresOn !== null && live.get(d.kind) !== d.expiresOn;
            const expired = d.expiresOn !== null && d.expiresOn < today;
            return (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 p-3" data-testid="asset-document">
                <div>
                  <button type="button" className="inline-flex items-center gap-1 font-medium underline-offset-4 hover:underline"
                    onClick={async () => {
                      try { window.open(await assetDocumentUrl(d), "_blank", "noopener"); }
                      catch (err) { toast.error("Could not open it", { description: err instanceof Error ? err.message : String(err) }); }
                    }}>
                    <FileText className="size-4" aria-hidden="true" />{d.title}
                  </button>
                  <div className="text-xs text-muted-foreground">
                    {DOCUMENT_KIND_LABEL[d.kind]} · {d.fileName} · added {d.uploadedAt.slice(0, 10)}
                    {d.uploadedByEmail ? ` by ${d.uploadedByEmail}` : ""}
                  </div>
                </div>
                {d.expiresOn && (
                  <span className={`text-xs ${superseded ? "text-muted-foreground" : expired ? "text-status-danger" : ""}`}>
                    {superseded ? `replaced (expired ${d.expiresOn})` : expired ? `expired ${d.expiresOn}` : `expires ${d.expiresOn}`}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <PermissionGate>
        <div className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[1fr_auto_auto_auto] sm:items-end">
          <div>
            <Label htmlFor="doc-title">Title</Label>
            <Input id="doc-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Gas safety certificate" />
          </div>
          <div>
            <Label htmlFor="doc-kind">Kind</Label>
            <select id="doc-kind" className="block h-9 rounded-md border bg-background px-2 text-sm" value={kind}
              onChange={(e) => setKind(e.target.value as AssetDocumentKind)}>
              {(Object.keys(DOCUMENT_KIND_LABEL) as AssetDocumentKind[]).map((k) => <option key={k} value={k}>{DOCUMENT_KIND_LABEL[k]}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="doc-expires">Expires (optional)</Label>
            <Input id="doc-expires" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="doc-file">File</Label>
            <Input id="doc-file" type="file" accept=".pdf,image/*,.docx,.txt" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          </div>
          <Button className="sm:col-span-4 sm:justify-self-end" disabled={busy || !file || title.trim() === ""} onClick={async () => {
            if (!file) return;
            setBusy(true);
            try {
              await uploadAssetDocument({ assetId, kind, title, expiresOn: expires || null, file });
              toast.success("Kept with the asset");
              setFile(null); setTitle(""); setExpires("");
              await load();
            } catch (err) {
              toast.error("Not uploaded", { description: err instanceof Error ? err.message : String(err) });
            } finally { setBusy(false); }
          }}>Upload</Button>
        </div>
      </PermissionGate>
    </section>
  );
}
