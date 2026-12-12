// The last few workbook imports, each with what undoing it would do (AI-001).
// The database decides what undo may remove and says why it kept the rest;
// this lists that, by name, rather than summarising it away.
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetchImports, undoImport, type ImportBatch } from "@/data/imports";
import { refreshCatalogue } from "@/stores/persistence";

const KIND: Record<string, string> = { PRODUCT: "product", SUB_RECIPE: "preparation", RECIPE: "dish" };

export function ImportHistory({ refreshKey }: { refreshKey: number }) {
  const [imports, setImports] = useState<ImportBatch[]>([]);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    fetchImports(3).then(setImports).catch(() => setImports([]));
  }, []);
  useEffect(load, [load, refreshKey]);

  async function undo(id: string) {
    setBusy(true);
    try {
      const r = await undoImport(id);
      toast.success(`${r.removed} removed${r.kept.length ? `, ${r.kept.length} kept` : ""}`, {
        description: r.kept.length ? "What was kept is listed under the import, with the reason." : undefined,
      });
      await refreshCatalogue();
    } catch (err) {
      toast.error("Not undone", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
      setConfirming(null);
      load();
    }
  }

  if (imports.length === 0) return null;
  return (
    <div className="mt-4 rounded-lg border p-3" data-testid="import-history">
      <h3 className="text-sm font-medium">Recent workbook imports</h3>
      <ul className="mt-2 space-y-2">
        {imports.map((b) => (
          <li key={b.id} className="text-xs" data-testid="import-row">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                <span className="font-medium">{b.sourceName ?? "Workbook"}</span>
                {" · "}{b.items} created by {b.createdByEmail ?? "someone"} on {b.createdAt.slice(0, 10)}
              </span>
              {b.undoneAt ? (
                <span className="text-muted-foreground">
                  Undone by {b.undoneByEmail ?? "someone"} on {b.undoneAt.slice(0, 10)}: {b.undoReport?.removed ?? 0} removed
                </span>
              ) : confirming === b.id ? (
                <span className="flex items-center gap-2">
                  <span>Remove what this import created and nobody has changed since?</span>
                  <Button size="sm" variant="outline" onClick={() => setConfirming(null)} disabled={busy}>Keep</Button>
                  <Button size="sm" variant="destructive" onClick={() => void undo(b.id)} disabled={busy}>
                    {busy ? "Undoing…" : "Undo import"}
                  </Button>
                </span>
              ) : (
                <Button size="sm" variant="outline" onClick={() => setConfirming(b.id)} disabled={b.items === 0}>
                  <Undo2 className="mr-1 size-3" aria-hidden="true" /> Undo
                </Button>
              )}
            </div>
            {b.undoReport && b.undoReport.kept.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-muted-foreground">
                {b.undoReport.kept.map((k) => (
                  <li key={`${k.kind}-${k.name}`}>Kept the {KIND[k.kind] ?? k.kind} {k.name}: {k.reason}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
