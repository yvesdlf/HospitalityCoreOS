// ---------------------------------------------------------------------------
// Where used
// ---------------------------------------------------------------------------
// Before changing a preparation, you want to know what it feeds. Editing a
// sub-recipe here is not a local act: the yield, the buffers and the cost per
// unit all flow into every dish above it, and deleting one breaks them
// silently.
//
// `getDependents` already walks that graph and is already tested for cycles
// and depth. It had no UI, so the information existed and nobody could see it.
// ---------------------------------------------------------------------------

import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Network } from "lucide-react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { whereUsed, type Draft, type UsedBy } from "@/engine/where-used";
import { formatCurrency, formatPercent } from "@/lib/format";
import { useCanSeeCosts } from "@/components/shared/hidden-cost";
import { venue } from "@/lib/venue";
import { useProductStore } from "@/stores/product-store";
import { useRecipeStore } from "@/stores/recipe-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";

interface Props {
  /** The product or sub-recipe being inspected. */
  entityId: string;
  /** Excluded from its own dependents list. */
  selfId?: string;
  /**
   * The entity as it stands in the editor, unsaved. Given it, each item says
   * what saving would do to its cost (SRF-004).
   */
  draft?: Draft;
}

export function WhereUsed({ entityId, draft }: Props) {
  const products = useProductStore((s) => s.products);
  const recipes = useRecipeStore((s) => s.recipes);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);

  const used = useMemo(
    () => whereUsed(entityId, { products, subRecipes, recipes }, draft),
    [entityId, products, recipes, subRecipes, draft],
  );
  const preparations = used.filter((u) => u.kind === "preparation");
  const dishes = used.filter((u) => u.kind === "dish");
  const total = used.length;
  const direct = used.filter((u) => u.direct).length;
  const moving = used.filter((u) => u.delta && !u.delta.isZero()).length;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <Network className="size-4" aria-hidden="true" />
          Where this is used
        </CardTitle>
        <CardDescription>
          {total === 0
            ? "Nothing depends on this yet, so changing it affects no dish."
            : `Changing this re-costs ${total} ${total === 1 ? "item" : "items"}, ${howReached(direct, total)}.` +
              (moving > 0 ? ` Saving your changes moves the cost of ${moving}.` : "")}
        </CardDescription>
      </CardHeader>

      {total > 0 && (
        <CardContent className="space-y-4">
          {preparations.length > 0 && (
            <UsedList title="Preparations" items={preparations} href={(id) => `/sub-recipes/${id}`} />
          )}
          {dishes.length > 0 && (
            <UsedList title="Dishes" items={dishes} href={(id) => `/recipes/${id}`} />
          )}
        </CardContent>
      )}
    </Card>
  );
}

function howReached(direct: number, total: number): string {
  if (direct === total) return total === 1 ? "which uses it directly" : "all of which use it directly";
  if (direct === 0) return "all through another preparation";
  return `${direct} directly and ${total - direct} through another preparation`;
}

function UsedList({ title, items, href }: { title: string; items: UsedBy[]; href: (id: string) => string }) {
  const canSeeCosts = useCanSeeCosts();
  const currency = venue().currency;
  return (
    <div>
      <h3 className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {title} ({items.length})
      </h3>
      <ul className="space-y-1.5 text-sm">
        {items.map((u) => {
          const moved = u.delta && !u.delta.isZero();
          return (
            <li key={u.id} className="flex items-baseline justify-between gap-3">
              <div className="min-w-0">
                <Link to={href(u.id)} className="block truncate underline-offset-4 hover:underline">
                  {u.name}
                </Link>
                <span className="text-xs text-muted-foreground">
                  {u.direct ? "Uses it directly" : `Through ${u.via ?? "another preparation"}`}
                </span>
              </div>
              <span className="shrink-0 text-right text-xs tabular-nums text-muted-foreground">
                {/* Without Costs every figure here is computed from zeros (IAM-003). */}
                {!canSeeCosts ? null : moved ? (
                  <>
                    {/* Written as a signed amount, so the direction is in the
                        text and not only in a colour. */}
                    <span className="font-medium text-foreground">
                      {u.delta!.isPositive() ? "+" : "−"}
                      {formatCurrency(u.delta!.abs(), currency)}
                    </span>
                    {u.foodCostPercentAfter != null && (
                      <span className="block">
                        {formatPercent(u.foodCostPercent ?? 0)} → {formatPercent(u.foodCostPercentAfter)}
                      </span>
                    )}
                  </>
                ) : (
                  u.foodCostPercent != null && formatPercent(u.foodCostPercent)
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
