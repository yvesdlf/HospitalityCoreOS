// ---------------------------------------------------------------------------
// Asset tags to print (AST-003)
// ---------------------------------------------------------------------------
// One tag per asset: the code large enough to read across a kitchen, the
// name, where it lives, and a QR code to the asset's page. The code carries
// the address and nothing else (lib/qr.ts), so a tag on a public corridor
// gives nobody anything without signing in.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { QrCode } from "@/components/shared/qr-code";
import { fetchAssets, type AssetRow } from "@/data/repository";
import { assetUrl } from "@/lib/qr";

export function AssetLabelsPage() {
  const [params] = useSearchParams();
  const ids = useMemo(() => (params.get("ids") ?? "").split(",").filter(Boolean), [params]);
  const [assets, setAssets] = useState<AssetRow[] | null>(null);
  useEffect(() => {
    fetchAssets()
      .then((all) => setAssets(all.filter((a) => a.status !== "DISPOSED" && (ids.length === 0 || ids.includes(a.id)))))
      .catch(() => setAssets([]));
  }, [ids]);

  if (assets === null) return <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>;

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3 print:hidden">
        <div>
          <h1 className="text-xl font-semibold">Asset tags</h1>
          <p className="text-sm text-muted-foreground">
            {assets.length} {assets.length === 1 ? "tag" : "tags"}. Print on label stock or plain paper and laminate;
            scanning one opens the asset, where a fault can be reported.
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" nativeButton={false} render={<Link to="/maintenance" />}>Back</Button>
          <Button onClick={() => window.print()} disabled={assets.length === 0}>
            <Printer className="mr-1 size-4" aria-hidden="true" />Print
          </Button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 print:grid-cols-3 print:gap-2" data-testid="asset-tags">
        {assets.map((a) => (
          <article key={a.id} data-testid="asset-tag"
            className="flex break-inside-avoid items-center gap-3 rounded-md border border-black p-3">
            <QrCode text={assetUrl(window.location.origin, a.id)} label={`Code for ${a.name}`} className="size-24 shrink-0" />
            <div className="min-w-0">
              <div className="font-mono text-2xl font-bold leading-none">{a.code}</div>
              <div className="mt-1 truncate text-sm font-medium">{a.name}</div>
              {a.locationName && <div className="truncate text-xs">{a.locationName}</div>}
              <div className="mt-1 text-[10px]">Scan to report a fault</div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
