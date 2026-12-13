// ---------------------------------------------------------------------------
// Bring an earlier version back (AUD-004)
// ---------------------------------------------------------------------------
// Offered only when "Later" is the latest version, so the comparison above it
// is exactly what bringing "Earlier" back would undo. It fills the editor and
// saves nothing: the person reads it and presses Save, which makes it the
// next version through the same rules as any edit.
// ---------------------------------------------------------------------------

import { History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PermissionGate } from "@/components/shared/permission-gate";
import type { EntityVersion } from "@/data/versions";

export function RestoreVersionButton({ from, to, latest, onRestore }: {
  from: EntityVersion; to: EntityVersion; latest: EntityVersion; onRestore: (v: EntityVersion) => void;
}) {
  if (to.versionNo !== latest.versionNo || from.versionNo === latest.versionNo) return null;
  return (
    <PermissionGate>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t pt-3">
        <Button size="sm" variant="outline" onClick={() => onRestore(from)}>
          <History className="mr-1 size-4" aria-hidden="true" />Bring back v{from.versionNo}
        </Button>
        <span className="text-xs text-muted-foreground">
          Undoes the changes above in the editor. Nothing is saved until you press Save, which makes it v{latest.versionNo + 1}.
        </span>
      </div>
    </PermissionGate>
  );
}

export function RestoredBanner({ versionNo, nextNo, leftOut = 0 }: { versionNo: number; nextNo: number | null; leftOut?: number }) {
  return (
    <div role="status" data-testid="restored-banner"
      className="mb-4 rounded-md border border-status-warning/40 bg-status-warning-soft p-3 text-sm">
      v{versionNo}'s content is in the editor, re-costed at today's prices. It is not saved:
      press Save to keep it{nextNo ? ` as v${nextNo}` : ""}, or Back to leave everything as it was.
      Status and prices are not brought back.
      {leftOut > 0 && (
        <strong className="mt-1 block">
          {leftOut === 1 ? "One ingredient" : `${leftOut} ingredients`} of v{versionNo} no longer
          in the catalogue {leftOut === 1 ? "was" : "were"} left out.
        </strong>
      )}
    </div>
  );
}
