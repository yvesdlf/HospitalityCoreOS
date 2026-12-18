// ---------------------------------------------------------------------------
// Every disposal and write-off the venue has asked for, in every state, for
// audit (0273). The figures were frozen when it was approved, so the book
// value written off is worked out from what was true that day, not from
// today's settings. Money is blank, not zero, for somebody without Costs.
// ---------------------------------------------------------------------------
import { useCallback, useEffect, useState } from "react";
import Decimal from "decimal.js";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { DISPOSAL_METHODS, correctAssetDisposal, fetchDisposalHistory, type DisposalHistoryRow } from "@/data/asset-lifecycle";
import { Input } from "@/components/ui/input";
import { bookValueOn, depreciationProblem, depreciationSchedule, formatLife } from "@/engine/asset-lifecycle";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

const formatDate = (iso: string) => new Date(iso).toLocaleDateString("en-GB");

const STATUS: Record<DisposalHistoryRow["status"], string> = {
  REQUESTED: "Waiting for a decision", APPROVED: "Approved", REJECTED: "Turned down", CANCELLED: "Withdrawn",
};

/** Book value on the day it went, from the frozen figures; null if they cannot say. */
export function bookValueAtDisposal(r: DisposalHistoryRow): Decimal | null {
  if (!r.valuesShown || r.purchaseCost === null || r.disposedOn === null) return null;
  if (r.lifeMonths === null || r.commissionedOn === null) return new Decimal(r.purchaseCost);
  const input = {
    cost: r.purchaseCost, residual: r.residualValue ?? 0, lifeMonths: r.lifeMonths,
    method: r.depreciationMethod ?? "STRAIGHT_LINE" as const, rate: r.rate, startOn: r.commissionedOn,
  };
  if (depreciationProblem(input)) return new Decimal(r.purchaseCost);
  return bookValueOn(depreciationSchedule(input), r.purchaseCost, r.disposedOn);
}

export function disposalHistoryCsv(rows: DisposalHistoryRow[]): string {
  return toCsv(
    ["Asset code", "Asset", "Category", "Method", "Reason", "Status", "Asked by", "Asked on", "Decided by", "Decided on", "Decision note",
     "Disposed on", "Cost", "Useful life (months)", "Residual", "Book value written off", "Proceeds", "Gain or loss"],
    rows.map((r) => {
      const book = bookValueAtDisposal(r);
      const proceeds = r.proceeds === null ? null : new Decimal(r.proceeds);
      return [r.assetCode, r.assetName, r.assetCategory, DISPOSAL_METHODS[r.method], r.reason, STATUS[r.status],
        r.requestedByEmail, r.requestedAt.slice(0, 10), r.decidedByEmail, r.decidedAt?.slice(0, 10) ?? null, r.decisionNote,
        r.disposedOn, r.purchaseCost === null ? null : new Decimal(r.purchaseCost).toFixed(2), r.lifeMonths,
        r.residualValue === null ? null : new Decimal(r.residualValue).toFixed(2),
        book?.toFixed(2) ?? null, proceeds?.toFixed(2) ?? null,
        book && proceeds ? proceeds.minus(book).toFixed(2) : null];
    }),
  );
}

export function DisposalHistory() {
  const [rows, setRows] = useState<DisposalHistoryRow[] | null>(null);
  const [fixing, setFixing] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setRows(await fetchDisposalHistory()); } catch (e) { toast.error((e as Error).message); setRows([]); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  if (rows === null) return null;
  const hidden = rows.some((r) => r.status === "APPROVED" && !r.valuesShown);

  return (
    <section className="space-y-2" data-testid="disposal-history">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-medium">Disposal and write-off history</h3>
          <p className="text-xs text-muted-foreground">
            Every request, approved or not. The figures were fixed on the day it was approved. The executive chef can correct them with a reason, and the original figures are kept.
            {hidden && " Costs are not shown to you, so money is blank, not zero."}
          </p>
        </div>
        <Button size="sm" variant="outline" disabled={rows.length === 0}
          onClick={() => downloadCsv(datedFilename("asset-disposals"), disposalHistoryCsv(rows))}>
          <Download className="size-4" aria-hidden="true" />History CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No asset has been put up for disposal.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Asset</TableHead>
                <TableHead>How and why</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Asked / decided</TableHead>
                <TableHead className="text-right">Book value</TableHead>
                <TableHead className="text-right">Fetched</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const book = bookValueAtDisposal(r);
                return [
                  <TableRow key={r.id} data-disposal={r.assetCode ?? r.id}>
                    <TableCell>
                      <div className="font-medium">{r.assetName}</div>
                      <div className="text-xs text-muted-foreground">
                        {r.assetCode}{r.lifeMonths !== null && ` · life ${formatLife(r.lifeMonths)}`}
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {DISPOSAL_METHODS[r.method]}
                      <div className="text-xs text-muted-foreground">{r.reason}</div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {STATUS[r.status]}
                      {r.decisionNote && <div className="text-xs text-muted-foreground">{r.decisionNote}</div>}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {r.requestedByEmail}, {formatDate(r.requestedAt)}
                      {r.decidedByEmail && <div>{r.decidedByEmail}, {formatDate(r.decidedAt!)}</div>}
                    </TableCell>
                    <TableCell className="text-right">{book === null ? "—" : <CurrencyDisplay value={book.toNumber()} />}</TableCell>
                    <TableCell className="text-right">
                      {r.proceeds === null ? "—" : <CurrencyDisplay value={Number(r.proceeds)} />}
                      {r.corrections > 0 && <div className="text-xs text-muted-foreground">corrected {r.corrections}×</div>}
                      {r.valuesShown && (
                        <Button size="sm" variant="ghost" className="h-6 px-1 text-xs" onClick={() => setFixing(fixing === r.id ? null : r.id)}>Correct</Button>
                      )}
                    </TableCell>
                  </TableRow>,
                  fixing === r.id && (
                    <TableRow key={`${r.id}-fix`}>
                      <TableCell colSpan={6}><CorrectionForm row={r} onDone={async () => { setFixing(null); await load(); }} /></TableCell>
                    </TableRow>
                  ),
                ];
              })}
            </TableBody>
          </Table>
        </div>
      )}
    </section>
  );
}

function CorrectionForm({ row, onDone }: { row: DisposalHistoryRow; onDone: () => Promise<void> }) {
  const [proceeds, setProceeds] = useState(row.proceeds === null ? "0" : new Decimal(row.proceeds).toFixed(2));
  const [on, setOn] = useState(row.disposedOn ?? "");
  const [reason, setReason] = useState("");
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={async (e) => {
      e.preventDefault();
      try { await correctAssetDisposal(row, proceeds, on, reason); toast.success("Disposal corrected; the original figures are kept"); await onDone(); }
      catch (err) { toast.error((err as Error).message); }
    }}>
      <Input aria-label="What it fetched" className="w-32" inputMode="decimal" value={proceeds} onChange={(e) => setProceeds(e.target.value)} />
      <Input aria-label="Disposed on" className="w-40" type="date" value={on} onChange={(e) => setOn(e.target.value)} />
      <Input aria-label="Why it is corrected" className="w-64" placeholder="Why (required)" value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button size="sm" type="submit" disabled={!reason.trim() || !on}>Save correction</Button>
      <span className="text-xs text-muted-foreground">Executive chef or deputy only.</span>
    </form>
  );
}
