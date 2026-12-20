// ---------------------------------------------------------------------------
// Every document in one list (DOC-001)
// ---------------------------------------------------------------------------
// yves's fix list: documents were only reachable record by record, so "what
// runs out next month" meant opening every supplier. This is the register,
// soonest expiry first. Who sees a row is still the record's own rule (0262):
// the list is whatever the database returns to this person.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { StatusChip } from "@/components/shared/status-chip";
import { isSupabaseConfigured } from "@/lib/supabase";
import { venueToday } from "@/lib/today";
import { documentState, type DocumentState } from "@/engine/supplier-documents";
import { fetchDocumentRegister, recordDocumentUrl, type DocumentRegisterRow } from "@/data/documents";

const STATE: Record<DocumentState, { label: string; tone: "success" | "warning" | "danger" | "neutral" }> = {
  VALID: { label: "Valid", tone: "success" },
  EXPIRING: { label: "Expires within 30 days", tone: "warning" },
  EXPIRED: { label: "Expired", tone: "danger" },
  NO_EXPIRY: { label: "No expiry date", tone: "neutral" },
};
const ON: Record<DocumentRegisterRow["parentType"], { word: string; path: string }> = {
  SUPPLIER: { word: "Supplier", path: "/suppliers/" },
  PRODUCT: { word: "Product", path: "/products/" },
  RECIPE: { word: "Recipe", path: "/recipes/" },
};

export function DocumentsPage() {
  const [rows, setRows] = useState<DocumentRegisterRow[] | null>(null);
  const [q, setQ] = useState("");
  const [only, setOnly] = useState<"all" | "attention">("all");
  const [today] = useState(() => venueToday());

  useEffect(() => {
    if (!isSupabaseConfigured) { setRows([]); return; }
    fetchDocumentRegister().then(setRows).catch((e) => {
      setRows([]);
      toast.error("Could not load documents", { description: e instanceof Error ? e.message : String(e) });
    });
  }, []);

  const shown = useMemo(() => (rows ?? []).filter((d) => {
    const state = documentState(d.expiresOn, today);
    if (only === "attention" && state !== "EXPIRED" && state !== "EXPIRING") return false;
    const text = `${d.title} ${d.fileName} ${d.parentName ?? ""} ${d.kind}`.toLowerCase();
    return text.includes(q.trim().toLowerCase());
  }), [rows, q, only, today]);

  async function open(d: DocumentRegisterRow) {
    try { window.open(await recordDocumentUrl(d), "_blank", "noopener"); }
    catch (e) { toast.error("Could not open the file", { description: e instanceof Error ? e.message : String(e) }); }
  }

  return (
    <div className="space-y-4">
      <PageHeader title="Documents" description="Every certificate, specification and method filed on a supplier, product or recipe, soonest expiry first. Notices go out 90, 30 and 7 days before one runs out. Asset papers stay on each asset." />
      <div className="flex flex-wrap items-center gap-2">
        <Input aria-label="Search documents" placeholder="Search title, file or record" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <select aria-label="Which documents" className="h-9 rounded-md border bg-transparent px-2 text-sm" value={only} onChange={(e) => setOnly(e.target.value as "all" | "attention")}>
          <option value="all">All</option>
          <option value="attention">Expired or expiring</option>
        </select>
      </div>
      {rows === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {rows.length === 0 ? "No documents yet. File one from a supplier, product or recipe." : "Nothing matches."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border">
          <table className="w-full text-sm" data-testid="document-register">
            <thead className="bg-muted/50 text-left">
              <tr><th className="p-2">Document</th><th className="p-2">On</th><th className="p-2">Kind</th><th className="p-2">Expires</th><th className="p-2">State</th><th className="p-2">Filed</th></tr>
            </thead>
            <tbody>
              {shown.map((d) => {
                const state = STATE[documentState(d.expiresOn, today)];
                return (
                  <tr key={d.id} className="border-t">
                    <td className="p-2"><button type="button" className="text-left underline underline-offset-4" onClick={() => open(d)}>{d.title}</button></td>
                    <td className="p-2"><Link className="underline underline-offset-4" to={ON[d.parentType].path + d.parentId}>{ON[d.parentType].word}: {d.parentName ?? "a record"}</Link></td>
                    <td className="p-2">{d.kind.charAt(0) + d.kind.slice(1).toLowerCase()}</td>
                    <td className="p-2 tabular-nums">{d.expiresOn ?? "—"}</td>
                    <td className="p-2"><StatusChip tone={state.tone}>{state.label}</StatusChip></td>
                    <td className="p-2 text-muted-foreground">{d.uploadedAt.slice(0, 10)}{d.uploadedByEmail ? ` · ${d.uploadedByEmail}` : ""}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
