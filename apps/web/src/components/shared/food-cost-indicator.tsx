import { cn } from "@/lib/utils";
import { formatPercent, type Formattable } from "@/lib/format";
import { useFoodCostTarget } from "@/stores/venue-store";
import { foodCostBand } from "@/engine/cost-summary";
import type { MoneyInput } from "@/engine/cost-engine";
import { HiddenCost, useCanSeeCosts } from "./hidden-cost";

interface FoodCostIndicatorProps {
  /**
   * Accepts a Decimal from the cost engine or a plain number from stored data.
   * Null means the dish has no price, which is said rather than shown as 0 %.
   */
  value: Formattable | null;
  className?: string;
}

/**
 * Food cost against target, using semantic status tokens (Design Bible §3.1).
 *
 * Bands come from the venue's own thresholds rather than invented numbers:
 * the venue's target and tolerance (25% ±2% unless it has set its own), so on-target is 23–27%, above
 * variance is a warning, and well over is a danger. The rule is
 * engine/cost-summary.ts `foodCostBand`, where it is tested.
 *
 * The percentage is always written out, so colour is supplementary — §4 and
 * §12 both forbid status carried by colour alone. `title` names the band for
 * anyone who cannot distinguish the fills.
 */
export function FoodCostIndicator({ value, className }: FoodCostIndicatorProps) {
  const { target, tolerance } = useFoodCostTarget();
  // A food cost percentage is the cost divided by a public price: showing it
  // shows the cost (IAM-003).
  const canSee = useCanSeeCosts();
  const upper = target + tolerance;
  const band = foodCostBand(value as MoneyInput | null, target, tolerance);

  const styles = {
    unpriced: "bg-muted text-muted-foreground",
    "on-target": "bg-status-success-soft text-status-success",
    over: "bg-status-warning-soft text-status-warning",
    "well-over": "bg-status-danger-soft text-status-danger",
  } as const;

  const description = {
    unpriced: "No menu price, so no food cost",
    "on-target": `On target (at or below ${upper}%)`,
    over: `Above target of ${target}%`,
    "well-over": `Well above target of ${target}%`,
  } as const;

  if (!canSee) return <HiddenCost className={cn("text-muted-foreground", className)} />;
  return (
    <span
      title={description[band]}
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tabular-nums",
        styles[band],
        className,
      )}
    >
      {value == null ? "No price" : formatPercent(value)}
    </span>
  );
}
