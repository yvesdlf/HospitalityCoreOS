// ---------------------------------------------------------------------------
// The annual asset walk-round (AST-011)
// ---------------------------------------------------------------------------
// Start one and the register is copied onto a sheet; walk it marking each
// asset found, found elsewhere, or missing; note anything not on the
// register; close it. Closing moves what was found elsewhere on the register.
// Nothing missing is disposed of here: that is a write-off, and it goes
// through request and approval on the asset's page.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  closeAssetAudit, fetchAssetAudits, fetchAuditLines, recordAssetCheck, recordUnregisteredFind, startAssetAudit,
  type AssetAudit, type AuditSheetLine,
} from "@/data/asset-audits";
import { fetchLocations, type LocationRow } from "@/data/operations";
import { auditVariance } from "@/engine/asset-audit";
import { useAuthStore } from "@/stores/auth-store";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

const SELECT = "h-8 rounded-md border bg-transparent px-2 text-sm";
const RESULT_LABEL: Record<string, string> = {
  FOUND: "Found", FOUND_ELSEWHERE: "Found elsewhere", MISSING: "Missing", UNREGISTERED: "Not on the register",
};

export function AssetAuditPanel() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [audits, setAudits] = useState<AssetAudit[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [lines, setLines] = useState<AuditSheetLine[]>([]);
  const [locations, setLocations] = useState<LocationRow[]>([]);
  const [title, setTitle] = useState(`Asset audit ${new Date().getFullYear()}`);
  const [find, setFind] = useState("");
  const [findAt, setFindAt] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [a, l] = await Promise.all([fetchAssetAudits(), fetchLocations()]);
      setAudits(a); setLocations(l.filter((x) => x.active));
      setChosen((c) => c ?? a[0]?.id ?? null);
    } catch (e) { toast.error((e as Error).message); setAudits([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const loadLines = useCallback(async () => {
    if (!chosen) { setLines([]); return; }
    try { setLines(await fetchAuditLines(chosen)); } catch (e) { toast.error((e as Error).message); }
  }, [chosen]);
  useEffect(() => { void loadLines(); }, [loadLines]);

  const audit = audits?.find((a) => a.id === chosen) ?? null;
  const v = useMemo(() => auditVariance(lines), [lines]);
  const open = audit?.status === "OPEN";

  async function act(f: () => Promise<void>, ok?: string) {
    setBusy(true);
    try { await f(); if (ok) toast.success(ok); await loadLines(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  if (audits === null) return <p className="text-sm text-muted-foreground">Loading…</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        {audits.length > 0 && (
          <div className="space-y-1">
            <Label htmlFor="audit-pick">Audit</Label>
            <select id="audit-pick" className={SELECT} value={chosen ?? ""} onChange={(e) => setChosen(e.target.value)}>
              {audits.map((a) => <option key={a.id} value={a.id}>{a.title} ({a.status === "OPEN" ? "open" : "closed"})</option>)}
            </select>
          </div>
        )}
        {!audits.some((a) => a.status === "OPEN") && orgId && (
          <form className="flex items-end gap-2" onSubmit={(e) => {
            e.preventDefault();
            void act(async () => { await startAssetAudit(orgId, title); setChosen(null); await load(); }, "Audit started");
          }}>
            <div className="space-y-1">
              <Label htmlFor="audit-title">New audit</Label>
              <Input id="audit-title" className="w-56" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>
            <Button size="sm" type="submit" disabled={busy || title.trim() === ""}>Start audit</Button>
          </form>
        )}
      </div>

      {audit && (
        <>
          <p className="text-sm" data-testid="audit-summary">
            {v.onRegister} on the register: {v.found} found, {v.foundElsewhere} found elsewhere, {v.missing} missing,{" "}
            {v.notChecked} not checked. {v.unregistered} found that are not on the register.
            {v.foundShare !== null && ` ${v.foundShare} % of what was checked was found.`}
          </p>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Asset</TableHead>
                  <TableHead>Should be</TableHead>
                  <TableHead>Result</TableHead>
                  {open && <TableHead className="text-right">Mark</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {lines.map((l) => (
                  <TableRow key={l.id} data-line={l.code ?? l.label}>
                    <TableCell><span className="font-medium">{l.label}</span>{l.code && <span className="ml-2 text-xs text-muted-foreground">{l.code}</span>}</TableCell>
                    <TableCell>{l.expectedLocation ?? "—"}</TableCell>
                    <TableCell>
                      {l.result ? RESULT_LABEL[l.result] : <span className="text-muted-foreground">Not checked</span>}
                      {l.foundLocation && ` (${l.foundLocation})`}
                    </TableCell>
                    {open && (
                      <TableCell className="text-right">
                        {l.assetId && (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => recordAssetCheck(l.id, "FOUND", null, null))}>Found</Button>
                            <select aria-label={`Found ${l.label} elsewhere`} className={SELECT} value="" disabled={busy}
                              onChange={(e) => e.target.value && void act(() => recordAssetCheck(l.id, "FOUND_ELSEWHERE", e.target.value, null))}>
                              <option value="">Elsewhere…</option>
                              {locations.filter((x) => x.name !== l.expectedLocation).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                            </select>
                            <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => recordAssetCheck(l.id, "MISSING", null, null))}>Missing</Button>
                          </div>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          {open && (
            <div className="flex flex-wrap items-end gap-3">
              <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => {
                e.preventDefault();
                void act(async () => { await recordUnregisteredFind(audit.id, find, findAt || null); setFind(""); }, "Recorded");
              }}>
                <div className="space-y-1">
                  <Label htmlFor="audit-find">Found, not on the register</Label>
                  <Input id="audit-find" className="w-56" value={find} onChange={(e) => setFind(e.target.value)} />
                </div>
                <select aria-label="Where it was found" className={SELECT} value={findAt} onChange={(e) => setFindAt(e.target.value)}>
                  <option value="">Where…</option>
                  {locations.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                </select>
                <Button size="sm" variant="outline" type="submit" disabled={busy || find.trim() === ""}>Add</Button>
              </form>
              <Button size="sm" disabled={busy} onClick={() => void act(async () => { await closeAssetAudit(audit.id); await load(); }, "Audit closed")}>
                Close audit
              </Button>
              {v.notChecked > 0 && (
                <span className="text-xs text-muted-foreground">{v.notChecked} not checked: they will be reported as not checked, not as missing.</span>
              )}
            </div>
          )}

          {v.actions.length > 0 && (
            <section aria-labelledby="audit-actions" className="space-y-1">
              <h3 id="audit-actions" className="text-sm font-medium">What to do</h3>
              <ul className="list-disc pl-5 text-sm">
                {v.actions.map((a) => <li key={a.lineId}><strong>{a.label}</strong>: {a.action}</li>)}
              </ul>
            </section>
          )}

          <Button size="sm" variant="outline" onClick={() => downloadCsv(datedFilename("asset-audit"), toCsv(
            ["Audit", "Asset code", "Asset", "Should be", "Result", "Found at", "Checked by", "Note"],
            lines.map((l) => [audit.title, l.code, l.label, l.expectedLocation, l.result ? RESULT_LABEL[l.result] : "Not checked",
              l.foundLocation, l.checkedByEmail, l.note]),
          ))}>
            <Download className="size-4" aria-hidden="true" />Variance CSV
          </Button>
        </>
      )}
    </div>
  );
}
