// ---------------------------------------------------------------------------
// DOC-001/002: the documents filed on one record
// ---------------------------------------------------------------------------
// Shown on a supplier, a product and a recipe. Whoever can see the record
// sees its documents; the database decides that (0262), so this lists
// whatever comes back. Filing needs write on the record's section, and
// changing a filed document's title, kind or expiry needs the executive chef:
// both are the database's refusals, shown as written. Documents are not
// deleted; a renewal is filed beside the old one.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useRef, useState } from "react";
import { FileText, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/shared/status-chip";
import { documentState, type DocumentState } from "@/engine/supplier-documents";
import {
  fetchRecordDocuments, fileRecordDocument, recordDocumentUrl, updateRecordDocument,
  type DocumentKind, type DocumentParent, type RecordDocument,
} from "@/data/documents";
import { venueToday } from "@/lib/today";

const KINDS: { value: DocumentKind; label: string }[] = [
  { value: "CERTIFICATE", label: "Certificate" }, { value: "SPECIFICATION", label: "Specification" },
  { value: "CONTRACT", label: "Contract" }, { value: "INSURANCE", label: "Insurance" },
  { value: "METHOD", label: "Method" }, { value: "OTHER", label: "Other" },
];
const STATE: Record<DocumentState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  VALID: { label: "Valid", tone: "success" },
  EXPIRING: { label: "Expires within 30 days", tone: "warning" },
  EXPIRED: { label: "Expired", tone: "danger" },
  NO_EXPIRY: { label: "No expiry date", tone: "neutral" },
};
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Shown where the record is not saved yet. A document is a row pointing at
 * its record and there is nothing to point at, but hiding the panel left
 * people thinking recipes had no documents at all (yves's fix list).
 */
export function RecordDocumentsUnsaved({ what }: { what: string }) {
  return (
    <Card size="sm" data-testid="documents-unsaved">
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="size-4" aria-hidden="true" />Documents</CardTitle></CardHeader>
      <CardContent><p className="text-sm text-muted-foreground">Save the {what} first, then file its specification, certificate or method here.</p></CardContent>
    </Card>
  );
}

export function RecordDocuments({ parentType, parentId, canWrite }: { parentType: DocumentParent; parentId: string; canWrite: boolean }) {
  const [docs, setDocs] = useState<RecordDocument[]>([]);
  const [file, setFile] = useState<File | null>(null);
  const [kind, setKind] = useState<DocumentKind>("CERTIFICATE");
  const [title, setTitle] = useState("");
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  const [today] = useState(() => venueToday());

  const load = useCallback(async () => {
    try { setDocs(await fetchRecordDocuments(parentType, parentId)); } catch { setDocs([]); }
  }, [parentType, parentId]);
  useEffect(() => { void load(); }, [load]);

  async function file_() {
    if (!file) return;
    setBusy(true);
    try {
      await fileRecordDocument({ parentType, parentId, file, kind, title: title || file.name, expiresOn: expires || null });
      toast.success("Document filed");
      setFile(null); setTitle(""); setExpires("");
      await load();
    } catch (err) {
      toast.error("The document was not filed", { description: said(err) });
    } finally { setBusy(false); }
  }

  async function changeExpiry(d: RecordDocument) {
    const next = window.prompt("New expiry date (YYYY-MM-DD), or blank for none. Changing it needs the executive chef.", d.expiresOn ?? "");
    if (next === null) return;
    try {
      await updateRecordDocument(d.id, { expiresOn: next.trim() || null });
      toast.success("Expiry changed");
      await load();
    } catch (err) {
      toast.error("Not changed", { description: said(err) });
    }
  }

  async function open(d: RecordDocument) {
    try { window.open(await recordDocumentUrl(d), "_blank", "noopener"); }
    catch (err) { toast.error("Could not open it", { description: said(err) }); }
  }

  return (
    <Card data-testid="record-documents">
      <CardHeader><CardTitle className="text-base">Filed documents</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {docs.length === 0 ? <p className="text-muted-foreground">Nothing filed yet.</p> : (
          <ul className="divide-y rounded-md border" aria-label="Filed documents">
            {docs.map((d) => {
              const st = STATE[documentState(d.expiresOn, today)];
              return (
                <li key={d.id} className="flex flex-wrap items-center gap-2 p-2">
                  <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
                  <button type="button" className="font-medium underline-offset-2 hover:underline" onClick={() => void open(d)}>{d.title}</button>
                  <span className="text-muted-foreground">{KINDS.find((k) => k.value === d.kind)?.label}</span>
                  {d.expiresOn && <span className="text-muted-foreground">expires {d.expiresOn}</span>}
                  <StatusChip tone={st.tone}>{st.label}</StatusChip>
                  <span className="text-xs text-muted-foreground">{d.uploadedByEmail}, {new Date(d.uploadedAt).toLocaleDateString()}
                    {d.changedAt && ` · changed by ${d.changedByEmail} ${new Date(d.changedAt).toLocaleDateString()}`}</span>
                  {canWrite && <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void changeExpiry(d)}>Change expiry</Button>}
                </li>
              );
            })}
          </ul>
        )}
        {canWrite && (
          <div className="grid gap-2 sm:grid-cols-5">
            <input ref={picker} type="file" className="hidden" aria-label="Document file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.heic,.docx,.txt"
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
            <Button variant="outline" onClick={() => picker.current?.click()}>
              <Upload className="mr-1 size-4" aria-hidden="true" />{file ? file.name : "Choose a file"}
            </Button>
            <select aria-label="Kind of document" className="rounded-md border bg-background px-2" value={kind} onChange={(e) => setKind(e.target.value as DocumentKind)}>
              {KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
            </select>
            <Input aria-label="Document title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            <Input aria-label="Document expires on" type="date" value={expires} onChange={(e) => setExpires(e.target.value)} />
            <Button disabled={!file || busy} onClick={() => void file_()}>File it</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
