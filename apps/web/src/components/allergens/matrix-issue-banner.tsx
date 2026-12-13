// Says whether the printed allergen matrix is still the current one. A dish
// whose allergens changed since it was issued means the copy on the wall is
// wrong, and front of house reads that copy to guests (1169/2011 Art 44).
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/shared/permission-gate";
import { fetchMatrixState, markMatrixIssued, type MatrixState } from "@/data/allergen-matrix";

export function MatrixIssueBanner() {
  const [state, setState] = useState<MatrixState | null>(null);
  const load = useCallback(() => { fetchMatrixState().then(setState).catch(() => setState(null)); }, []);
  useEffect(load, [load]);
  if (!state) return null;

  const stale = state.changedSinceIssue.length > 0;
  return (
    <div data-testid="matrix-issue"
      className={`mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-sm print:hidden ${
        stale ? "border-status-danger/40 bg-status-danger-soft" : ""}`}>
      <p>
        {state.lastIssuedAt === null ? (
          <>This matrix has not been marked as issued yet. Mark it once you print and put it up.</>
        ) : stale ? (
          <>
            <span className="font-medium text-status-danger">Needs re-issuing.</span>{" "}
            Allergens changed on {state.changedSinceIssue.join(", ")} since it was issued on{" "}
            {state.lastIssuedAt.slice(0, 10)}. Print it again and replace the copy in use.
          </>
        ) : (
          <>Current: issued on {state.lastIssuedAt.slice(0, 10)}{state.lastIssuedBy && <> by {state.lastIssuedBy}</>}, and no dish's allergens have changed since.</>
        )}
      </p>
      <PermissionGate>
        <Button size="sm" variant={stale ? "default" : "outline"} onClick={async () => {
          try { await markMatrixIssued(); toast.success("Marked as issued"); load(); }
          catch (err) { toast.error("Not marked", { description: err instanceof Error ? err.message : String(err) }); }
        }}>Mark as issued</Button>
      </PermissionGate>
    </div>
  );
}
