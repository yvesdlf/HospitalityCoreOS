// ---------------------------------------------------------------------------
// Compare two saved versions side by side (AUD-003)
// ---------------------------------------------------------------------------
// Defaults to the latest against the one before it: "what did the last save
// change?" is the question most often asked of a history.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { fieldLabel } from "@/components/shared/edit-history-panel";
import { fetchVersions, type EntityVersion, type VersionedEntity } from "@/data/versions";
import { diffVersions, showValue } from "@/engine/version-diff";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";

const STATUS_WORD = { added: "Added", removed: "Removed", changed: "Changed" } as const;

export function VersionCompare({ entity, entityId, extra }: {
  entity: VersionedEntity; entityId: string;
  /** Rendered under the comparison with the two versions chosen (AUD-004 puts Revert here). */
  extra?: (from: EntityVersion, to: EntityVersion, latest: EntityVersion) => ReactNode;
}) {
  const [versions, setVersions] = useState<EntityVersion[]>([]);
  const [fromNo, setFromNo] = useState<number | null>(null);
  const [toNo, setToNo] = useState<number | null>(null);
  const products = useProductStore((s) => s.products);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);

  useEffect(() => {
    let live = true;
    fetchVersions(entity, entityId).then((v) => {
      if (!live) return;
      setVersions(v);
      if (v.length >= 2) { setToNo(v[0].versionNo); setFromNo(v[1].versionNo); }
    }).catch((err) => toast.error("Could not load versions", { description: err instanceof Error ? err.message : String(err) }));
    return () => { live = false; };
  }, [entity, entityId]);

  const from = versions.find((v) => v.versionNo === fromNo) ?? null;
  const to = versions.find((v) => v.versionNo === toNo) ?? null;
  const diff = useMemo(() => (from && to ? diffVersions(from.snapshot, to.snapshot) : null), [from, to]);
  const nameOf = (id: string | null, kind: "product" | "preparation" | null) =>
    !id ? "—" : (kind === "preparation" ? subRecipes.find((s) => s.id === id)?.name : products.find((p) => p.id === id)?.name) ?? "an item no longer in the catalogue";
  const when = (v: EntityVersion) => `v${v.versionNo} · ${v.savedAt.slice(0, 16).replace("T", " ")}${v.savedByEmail ? ` · ${v.savedByEmail}` : ""}`;

  return (
    <Card data-testid="version-compare" id="versions" className="scroll-mt-20">
      <CardHeader><CardTitle className="text-base">Compare versions</CardTitle></CardHeader>
      <CardContent>
        {versions.length < 2 ? (
          <p className="text-sm text-muted-foreground">
            {versions.length === 0 ? "No saved versions yet." : "Saved once so far. Each save keeps a version; after the next one, any two can be compared here."}
          </p>
        ) : (
          <>
            <div className="mb-4 flex flex-wrap gap-3">
              {([["ver-from", "Earlier", fromNo, setFromNo], ["ver-to", "Later", toNo, setToNo]] as const).map(([id, text, value, set]) => (
                <div key={id}>
                  <Label htmlFor={id}>{text}</Label>
                  {/* drifting-date: the options carry save times, which a visual
                      baseline must not hold (tests/visual.spec.ts masks them). */}
                  <select id={id} data-testid="drifting-date" className="block h-9 rounded-md border bg-background px-2 text-sm" value={value ?? ""}
                    onChange={(e) => set(Number(e.target.value))}>
                    {versions.map((v) => <option key={v.id} value={v.versionNo}>{when(v)}</option>)}
                  </select>
                </div>
              ))}
            </div>
            {diff && diff.fields.length === 0 && diff.lines.length === 0 ? (
              <p className="text-sm text-muted-foreground">These two versions say the same thing.</p>
            ) : diff && (
              <div className="space-y-4">
                {diff.fields.length > 0 && (
                  <table className="w-full text-sm" data-testid="version-fields">
                    <thead>
                      <tr className="text-left text-xs text-muted-foreground">
                        <th className="py-1 pr-3 font-normal">Field</th>
                        <th className="py-1 pr-3 font-normal">v{from?.versionNo}</th>
                        <th className="py-1 font-normal">v{to?.versionNo}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diff.fields.map((f) => (
                        <tr key={f.key} className="border-t align-top">
                          <td className="py-1.5 pr-3 font-medium">{fieldLabel(entity, f.key)}</td>
                          <td className="py-1.5 pr-3 text-muted-foreground line-through decoration-muted-foreground/50">{showValue(f.before)}</td>
                          <td className="py-1.5">{showValue(f.after)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
                {diff.lines.length > 0 && (
                  <div>
                    <h3 className="mb-1 text-sm font-medium">Ingredient lines</h3>
                    <ul className="space-y-1 text-sm" data-testid="version-lines">
                      {diff.lines.map((l, i) => {
                        const qty = (s: Record<string, unknown> | null) => (s ? `${showValue(s.nett_qty)} ${showValue(s.nett_unit)}` : "");
                        return (
                          <li key={i} className="flex flex-wrap gap-x-2">
                            <span className={l.status === "added" ? "text-status-success" : l.status === "removed" ? "text-status-danger" : ""}>
                              {STATUS_WORD[l.status]}
                            </span>
                            <span className="font-medium">{nameOf(l.uses, l.usesKind)}</span>
                            <span className="text-muted-foreground">
                              {l.status === "changed"
                                ? l.fields.map((f) => `${fieldLabel("recipe_lines", f.key)} ${showValue(f.before)} → ${showValue(f.after)}`).join("; ")
                                : qty(l.after ?? l.before)}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </div>
            )}
            {from && to && extra?.(from, to, versions[0])}
          </>
        )}
      </CardContent>
    </Card>
  );
}
