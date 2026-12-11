import { formatCurrency, type Formattable } from "@/lib/format";
import { venue } from "@/lib/venue";
import { cn } from "@/lib/utils";
import { HiddenCost, useCanSeeCosts } from "./hidden-cost";

interface CurrencyDisplayProps {
  /** Accepts a Decimal straight from the cost engine, or a stored string field. */
  value: Formattable;
  currency?: string;
  /**
   * Decimal places. Defaults to the currency's convention (0 for IDR); pass
   * 2-4 for per-unit costs, which would otherwise render as "Rp 0".
   */
  decimals?: number;
  className?: string;
  /**
   * The figure is a cost or a buying price (IAM-003). Without the Costs
   * section it is shown as hidden rather than as the zero it arrives as.
   * Leave it off for selling prices, which are printed on the menu.
   */
  cost?: boolean;
}

export function CurrencyDisplay({
  value,
  currency = venue().currency,
  decimals,
  className,
  cost = false,
}: CurrencyDisplayProps) {
  const canSee = useCanSeeCosts();
  if (cost && !canSee) {
    return <HiddenCost className={cn("tabular-nums text-muted-foreground", className)} />;
  }
  return (
    <span className={cn("tabular-nums", className)}>
      {formatCurrency(value, currency, decimals)}
    </span>
  );
}
