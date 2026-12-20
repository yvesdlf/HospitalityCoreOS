// ---------------------------------------------------------------------------
// Two dishes side by side (RCP-006)
// ---------------------------------------------------------------------------
// Usually a dish and its copy after a change: what moved per portion, in
// ingredients, cost, food cost and nutrition. Both dishes are in the address
// (?a=&b=), so a comparison can be sent to whoever decides between them.
// ---------------------------------------------------------------------------

import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { HiddenCost, useCanSeeCosts } from "@/components/shared/hidden-cost";
import { useRecipeStore } from "@/stores/recipe-store";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { compareRecipes } from "@/engine/recipe-compare";

const NUTRIENT_LABEL: Record<string, string> = {
  kcal: "Energy (kcal)", fatG: "Fat (g)", carbsG: "Carbohydrate (g)", proteinG: "Protein (g)", sodiumMg: "Sodium (mg)",
};

function signed(n: number | string) {
  const v = Number(n);
  return v > 0 ? `+${n}` : String(n);
}

export function RecipeComparePage() {
  const [params, setParams] = useSearchParams();
  const recipes = useRecipeStore((s) => s.recipes);
  const products = useProductStore((s) => s.products);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const canSeeCosts = useCanSeeCosts();
  const a = recipes.find((r) => r.id === params.get("a"));
  const b = recipes.find((r) => r.id === params.get("b"));
  const comparison = useMemo(() => (a && b ? compareRecipes(a, b) : null), [a, b]);
  const nameOf = (key: string) => {
    const id = key.slice(2);
    return key.startsWith("p:")
      ? (products.find((p) => p.id === id)?.name ?? "Unknown ingredient")
      : (subRecipes.find((s) => s.id === id)?.name ?? "Unknown preparation");
  };
  const choose = (side: "a" | "b", id: string) => {
    const next = new URLSearchParams(params);
    next.set(side, id);
    setParams(next, { replace: true });
  };
  const sorted = [...recipes].sort((x, y) => x.name.localeCompare(y.name));

  return (
    <div className="space-y-6">
      <PageHeader title="Compare dishes" description="Per portion: what changes between two dishes, usually a dish and the copy made with Duplicate to try a change. For two saved versions of one dish, open it and use Versions.">
        <Button variant="outline" nativeButton={false} render={<Link to="/recipes" />}>
          <ArrowLeft className="mr-1 size-4" />
          Back
        </Button>
      </PageHeader>

      {a && b && a.id === b.id && (
        <p className="rounded-md bg-muted px-3 py-2 text-sm">
          That is the same dish twice. To see what changed between two of its saves,{" "}
          <Link to={`/recipes/${a.id}#versions`} className="underline underline-offset-4">open its versions</Link>.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        {(["a", "b"] as const).map((side) => (
          <label key={side} className="space-y-1 text-sm">
            <span className="font-medium">{side === "a" ? "Dish" : "Compared with"}</span>
            <select
              className="h-9 w-full rounded-md border bg-transparent px-2"
              aria-label={side === "a" ? "First dish" : "Second dish"}
              value={params.get(side) ?? ""}
              onChange={(e) => choose(side, e.target.value)}
            >
              <option value="">Choose a dish</option>
              {sorted.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </label>
        ))}
      </div>

      {comparison && a && b && (
        <>
          <table className="w-full text-sm" aria-label="Totals per portion">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2"></th>
                <th>{a.name}</th>
                <th>{b.name}</th>
                <th>Change</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <th scope="row" className="py-2 text-left font-normal">Cost a portion</th>
                {canSeeCosts ? (
                  <>
                    <td><CurrencyDisplay value={comparison.costPerPortion.a} /></td>
                    <td><CurrencyDisplay value={comparison.costPerPortion.b} /></td>
                    <td data-testid="cost-delta">{signed(comparison.costPerPortion.delta)}</td>
                  </>
                ) : (
                  <td colSpan={3}><HiddenCost /></td>
                )}
              </tr>
              <tr className="border-b">
                <th scope="row" className="py-2 text-left font-normal">Food cost</th>
                {canSeeCosts ? (
                  <>
                    <td>{comparison.foodCostPercent.a ?? "No price"}{comparison.foodCostPercent.a != null && "%"}</td>
                    <td>{comparison.foodCostPercent.b ?? "No price"}{comparison.foodCostPercent.b != null && "%"}</td>
                    <td data-testid="food-cost-delta">
                      {comparison.foodCostPercent.delta == null ? "—" : `${signed(comparison.foodCostPercent.delta)} pts`}
                    </td>
                  </>
                ) : (
                  <td colSpan={3}><HiddenCost /></td>
                )}
              </tr>
              {comparison.nutrition.map((n) => (
                <tr key={n.field} className="border-b">
                  <th scope="row" className="py-2 text-left font-normal">{NUTRIENT_LABEL[n.field]}</th>
                  <td>{n.a}</td>
                  <td>{n.b}</td>
                  <td>{signed(n.delta)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <table className="w-full text-sm" aria-label="Ingredients per portion">
            <thead>
              <tr className="border-b text-left">
                <th className="py-2">Ingredient</th>
                <th>{a.name}</th>
                <th>{b.name}</th>
              </tr>
            </thead>
            <tbody>
              {comparison.lines.map((l) => (
                <tr key={l.key} className="border-b" data-in={l.in}>
                  <td className="py-2">
                    {nameOf(l.key)}
                    {l.in !== "both" && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        only in {l.in === "a" ? a.name : b.name}
                      </span>
                    )}
                  </td>
                  <td>{l.qtyA == null ? "—" : `${l.qtyA} ${l.unit}`}</td>
                  <td>{l.qtyB == null ? "—" : `${l.qtyB} ${l.unit}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
