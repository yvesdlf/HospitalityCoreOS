// ---------------------------------------------------------------------------
// Disposing of an asset (AST-010)
// ---------------------------------------------------------------------------
// One person asks with a reason; somebody else who may write Costs decides
// and says what it fetched. The database enforces both (0240): this says the
// rule before anybody presses a button, so a refusal is never news.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  DISPOSAL_METHODS, cancelAssetDisposal, decideAssetDisposal, fetchAssetDisposals, requestAssetDisposal,
  type AssetDisposal, type DisposalMethod,
} from "@/data/asset-lifecycle";
import { useAuthStore } from "@/stores/auth-store";

const SELECT = "h-9 rounded-md border bg-transparent px-2 text-sm";

export function AssetDisposalPanel({ assetId, assetName, disposed, onChanged }: {
  assetId: string; assetName: string; disposed: boolean; onChanged: () => void;
}) {
  const me = useAuthStore((s) => s.session?.user.id ?? null);
  const [rows, setRows] = useState<AssetDisposal[]>([]);
  const [method, setMethod] = useState<DisposalMethod>("SCRAPPED");
  const [reason, setReason] = useState("");
  const [proceeds, setProceeds] = useState("0");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRows(await fetchAssetDisposals(assetId)); } catch (e) { toast.error((e as Error).message); }
  }, [assetId]);
  useEffect(() => { void load(); }, [load]);

  async function act(f: () => Promise<void>, ok: string) {
    setBusy(true);
    try { await f(); toast.success(ok); await load(); onChanged(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(false); }
  }

  const open = rows.find((r) => r.status === "REQUESTED");
  return (
    <section aria-labelledby="disposal" className="space-y-3 rounded-lg border p-4">
      <h2 id="disposal" className="font-medium">Disposal</h2>
      {!disposed && !open && (
        <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => {
          e.preventDefault();
          void act(async () => { await requestAssetDisposal(assetId, method, reason); setReason(""); }, "Disposal requested");
        }}>
          <div className="space-y-1">
            <Label htmlFor="disp-method">How</Label>
            <select id="disp-method" className={SELECT} value={method} onChange={(e) => setMethod(e.target.value as DisposalMethod)}>
              {Object.entries(DISPOSAL_METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <div className="min-w-64 flex-1 space-y-1">
            <Label htmlFor="disp-reason">Why</Label>
            <Input id="disp-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder={`Why ${assetName} should go`} />
          </div>
          <Button size="sm" type="submit" disabled={busy || reason.trim() === ""}>Request disposal</Button>
          <p className="w-full text-xs text-muted-foreground">
            Somebody else who may change costs approves it and records what it fetched. Nobody approves their own.
          </p>
        </form>
      )}
      {open && (
        <div className="space-y-2 rounded-md bg-muted/40 p-3 text-sm">
          <div>
            <strong>{DISPOSAL_METHODS[open.method]}</strong>, asked by {open.requestedByEmail}: {open.reason}
          </div>
          {open.requestedBy === me ? (
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground">Waiting for somebody else to decide.</span>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(() => cancelAssetDisposal(open.id), "Withdrawn")}>Withdraw</Button>
            </div>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="space-y-1">
                <Label htmlFor="disp-proceeds">What it fetched</Label>
                <Input id="disp-proceeds" className="w-32" inputMode="decimal" value={proceeds} onChange={(e) => setProceeds(e.target.value)} />
              </div>
              <div className="min-w-48 flex-1 space-y-1">
                <Label htmlFor="disp-note">Note (needed to turn it down)</Label>
                <Input id="disp-note" value={note} onChange={(e) => setNote(e.target.value)} />
              </div>
              <Button size="sm" disabled={busy || proceeds.trim() === ""}
                onClick={() => void act(() => decideAssetDisposal(open.id, true, proceeds.trim(), note || null), "Disposal approved")}>Approve disposal</Button>
              <Button size="sm" variant="outline" disabled={busy || note.trim() === ""}
                onClick={() => void act(() => decideAssetDisposal(open.id, false, null, note), "Turned down")}>Turn down</Button>
            </div>
          )}
        </div>
      )}
      {rows.filter((r) => r.status !== "REQUESTED").length > 0 && (
        <ul className="space-y-1 text-xs text-muted-foreground">
          {rows.filter((r) => r.status !== "REQUESTED").map((r) => (
            <li key={r.id}>
              {new Date(r.requestedAt).toLocaleDateString("en-GB")}: {DISPOSAL_METHODS[r.method]} asked by {r.requestedByEmail} ({r.reason}),{" "}
              {r.status.toLowerCase()}{r.decidedByEmail ? ` by ${r.decidedByEmail}` : ""}{r.decisionNote ? `: ${r.decisionNote}` : ""}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
