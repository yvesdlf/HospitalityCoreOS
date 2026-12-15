// ---------------------------------------------------------------------------
// One asset: what a scanned tag opens (AST-003)
// ---------------------------------------------------------------------------
// Somebody scanning the tag on a chiller is usually standing in front of it
// with a problem, so the page leads with "Report a fault" and the jobs
// already open against it, before the history. What they may see and do is
// the database's: a member without maintenance access sees "not found".
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Printer, Wrench } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PermissionGate } from "@/components/shared/permission-gate";
import { QrCode } from "@/components/shared/qr-code";
import { AssetDocuments } from "@/components/maintenance/asset-documents";
import { AssetDisposalPanel } from "@/components/maintenance/asset-disposal";
import { AssetSpareParts } from "@/components/maintenance/asset-spare-parts";
import {
  createWorkOrder, fetchAssets, fetchWorkOrders, type AssetRow, type WorkOrderRow,
} from "@/data/repository";
import { assetUrl } from "@/lib/qr";
import { venueToday } from "@/lib/today";

export function AssetPage() {
  const { id = "" } = useParams();
  const [asset, setAsset] = useState<AssetRow | null | undefined>(undefined);
  const [jobs, setJobs] = useState<WorkOrderRow[]>([]);
  const [fault, setFault] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [assets, orders] = await Promise.all([fetchAssets(), fetchWorkOrders()]);
      setAsset(assets.find((a) => a.id === id) ?? null);
      setJobs(orders.filter((w) => w.assetId === id));
    } catch (err) {
      setAsset(null);
      toast.error("Could not load the asset", { description: err instanceof Error ? err.message : String(err) });
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (asset === undefined) return <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>;
  if (asset === null) {
    return (
      <div className="py-12 text-center text-sm">
        <p className="font-medium">This asset is not in the register you can see.</p>
        <p className="mt-1 text-muted-foreground">It may belong to another venue, or need maintenance access.</p>
        <Link to="/maintenance" className="mt-3 inline-block underline underline-offset-4">Back to maintenance</Link>
      </div>
    );
  }

  // The owner is told at 90, 30 and 7 days (0193); the page says it too, so
  // whoever is about to raise a repair knows a claim may still be possible.
  const warrantyDays = asset.warrantyUntil
    ? Math.round((Date.parse(asset.warrantyUntil) - Date.parse(venueToday())) / 86_400_000) : null;
  const open = jobs.filter((w) => !["COMPLETED", "VERIFIED", "CANCELLED"].includes(w.status));
  const closed = jobs.filter((w) => !open.includes(w));

  return (
    <div className="space-y-6" data-testid="asset-page">
      <PageHeader title={asset.name} description={`${asset.code} · ${asset.category}${asset.locationName ? ` · ${asset.locationName}` : ""}`}>
        <Button variant="outline" nativeButton={false} render={<Link to={`/maintenance/assets/labels?ids=${encodeURIComponent(asset.id)}`} />}>
          <Printer className="mr-1 size-4" aria-hidden="true" />Print its tag
        </Button>
      </PageHeader>

      <section className="rounded-lg border p-4" aria-labelledby="report-fault">
        <h2 id="report-fault" className="flex items-center gap-2 text-sm font-medium">
          <Wrench className="size-4" aria-hidden="true" />Report a fault
        </h2>
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <div className="min-w-64 flex-1">
            <Label htmlFor="fault">What is wrong</Label>
            <Input id="fault" value={fault} onChange={(e) => setFault(e.target.value)}
              placeholder="e.g. door seal torn, reading 9 °C" />
          </div>
          <PermissionGate>
            <Button disabled={busy || fault.trim() === ""} onClick={async () => {
              setBusy(true);
              try {
                const job = await createWorkOrder({
                  title: fault.trim(), detail: null, assetId: asset.id, locationId: asset.locationId,
                  businessUnitId: null, priority: asset.criticality === "CRITICAL" ? "HIGH" : "NORMAL", dueBy: null,
                });
                toast.success(`Raised ${job.reference ?? "a job"}`);
                setFault("");
                await load();
              } catch (err) {
                toast.error("Not raised", { description: err instanceof Error ? err.message : String(err) });
              } finally { setBusy(false); }
            }}>Raise a job</Button>
          </PermissionGate>
        </div>
      </section>

      <section aria-labelledby="open-jobs">
        <h2 id="open-jobs" className="mb-2 text-sm font-medium">Open jobs ({open.length})</h2>
        {open.length === 0 ? <p className="text-sm text-muted-foreground">None open.</p> : (
          <ul className="divide-y rounded-lg border text-sm" data-testid="asset-open-jobs">
            {open.map((w) => (
              <li key={w.id} className="flex justify-between gap-3 p-3">
                <span><span className="font-mono text-xs">{w.reference}</span> {w.title}</span>
                <span className="text-xs text-muted-foreground">{w.status.toLowerCase().replace("_", " ")}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="history" className="grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <h2 id="history" className="mb-2 text-sm font-medium">History</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
            <dt className="text-muted-foreground">Faults this year</dt><dd>{asset.jobsYear}</dd>
            <dt className="text-muted-foreground">Last serviced</dt><dd>{asset.lastServicedAt?.slice(0, 10) ?? "never"}</dd>
            <dt className="text-muted-foreground">Warranty until</dt>
            <dd data-testid="asset-warranty">
              {asset.warrantyUntil ?? "not recorded"}
              {warrantyDays !== null && warrantyDays >= 0 && warrantyDays <= 90 && (
                <span className="ml-1 text-status-warning">(ends in {warrantyDays} days)</span>
              )}
              {warrantyDays !== null && warrantyDays < 0 && <span className="ml-1 text-muted-foreground">(ended)</span>}
            </dd>
            <dt className="text-muted-foreground">Status</dt><dd>{asset.status.toLowerCase().replace(/_/g, " ")}</dd>
          </dl>
          {closed.length > 0 && (
            <ul className="mt-3 space-y-1 text-xs text-muted-foreground">
              {closed.slice(0, 10).map((w) => (
                <li key={w.id}>{w.raisedAt.slice(0, 10)} · {w.reference} {w.title}</li>
              ))}
            </ul>
          )}
        </div>
        <QrCode text={assetUrl(window.location.origin, asset.id)} label={`Code for ${asset.name}`} className="size-28" />
      </section>

      <AssetDocuments assetId={asset.id} />
      <AssetSpareParts assetId={asset.id} assetName={asset.name} assetCode={asset.code} />
      <AssetDisposalPanel assetId={asset.id} assetName={asset.name} disposed={asset.status === "DISPOSED"} onChanged={() => void load()} />
    </div>
  );
}
