// ---------------------------------------------------------------------------
// What a screen shows where a cost is not the reader's to see (IAM-003)
// ---------------------------------------------------------------------------
// Since 0166 a member without the Costs section reads no cost row at all, and
// the mappers turn the missing figure into zero. A zero on a dish reads as "this
// costs nothing", which is a false statement, so every place that prints a cost
// asks this module first and prints a dash with the reason instead.
//
// Presentation only: the database is what withholds the figures.
// ---------------------------------------------------------------------------

import { AlertTriangle, Lock } from "lucide-react";
import { useCanReadSection } from "@/stores/access-store";

export const COSTS_SECTION = "COSTS";
export const HIDDEN_COST_REASON =
  "Hidden: costs and prices are granted by the person you report to.";

export function useCanSeeCosts(): boolean {
  return useCanReadSection(COSTS_SECTION);
}

/** In place of one figure. */
export function HiddenCost({ className }: { className?: string }) {
  return (
    <span className={className} title={HIDDEN_COST_REASON} aria-label="Cost hidden">
      —
    </span>
  );
}

/** In place of a whole panel of figures. */
export function HiddenCostsNotice() {
  return (
    <p className="flex items-start gap-2 text-sm text-muted-foreground" role="note">
      <Lock className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{HIDDEN_COST_REASON}</span>
    </p>
  );
}

/**
 * The figures were written before a change somebody without Costs made, so
 * they describe a dish that no longer exists. Shown to whoever can see them.
 */
export function NeedsRecostNotice({ show }: { show?: boolean }) {
  if (!show) return null;
  return (
    <p
      className="flex items-start gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 p-2 text-sm"
      role="status"
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
      <span>
        Needs re-costing: it was changed by somebody who cannot see costs, so
        the saved figures (in lists, reports and menus) are from before that
        change. Saving it here writes the figures shown below.
      </span>
    </p>
  );
}
