// ---------------------------------------------------------------------------
// Recipe sheet — DOC4 §11.3
// ---------------------------------------------------------------------------
// The formatted recipe as a component, so the single-recipe page and a
// collection printing twenty of them share one template. Two copies of a
// layout drift, and the one that drifts is the one nobody was looking at.
// ---------------------------------------------------------------------------

import { groupLines, hasGroups } from "@/engine/line-groups";
import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import { TriangleAlert } from "lucide-react";
import type { Recipe } from "@ccos/shared";

import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { allergenBreakdown } from "@/engine/allergen-breakdown";
import { RecipeAllergenMatrix } from "@/components/recipes/recipe-allergen-matrix";
import { nutritionCoverage, deriveRecipeNutrition } from "@/engine/nutrition-engine";
import { resolveAllergens } from "@/lib/allergens";
import { formatCurrency, formatPercent, formatNumber } from "@/lib/format";
import { useCanSeeCosts } from "@/components/shared/hidden-cost";
import { AllergenGlyph } from "@/components/shared/allergen-glyph";
import { QrCode } from "@/components/shared/qr-code";

export function RecipeSheet({
  recipe,
  withCosts = true,
  qrUrl,
}: {
  recipe: Recipe;
  /**
   * The manager's copy has costs; the kitchen's does not (RCP-008). Left
   * out rather than dashed: a pinned-up sheet with a cost column full of
   * dashes still tells the pass that the costs exist and someone hid them.
   */
  withCosts?: boolean;
  /** Where the code on the sheet points. No code without one. */
  qrUrl?: string;
}) {
  const canSeeCosts = useCanSeeCosts();
  // A person who cannot see costs gets the kitchen copy whatever was asked
  // for; the database already sent them no cost rows (104), and this keeps
  // the sheet from printing a column of dashes on their behalf.
  const showCosts = withCosts && canSeeCosts;
  const grouped = hasGroups(recipe.ingredientLines);
  // Zero is what a hidden cost arrives as; on paper that reads as free.
  const costText = (v: Parameters<typeof formatCurrency>[0]) =>
    canSeeCosts ? formatCurrency(v) : "—";
  const products = useProductStore((s) => s.products);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const getProduct = useProductStore((s) => s.getById);
  const getSubRecipe = useSubRecipeStore((s) => s.getById);

  const breakdown = useMemo(
    () => allergenBreakdown(recipe.ingredientLines, { products, subRecipes }),
    [recipe, products, subRecipes],
  );

  const nutrition = useMemo(
    () =>
      deriveRecipeNutrition(recipe.ingredientLines, recipe.portion.yieldQty, {
        getProduct,
        getSubRecipe,
      }),
    [recipe, getProduct, getSubRecipe],
  );

  const coverage = useMemo(
    () => nutritionCoverage(recipe.ingredientLines, { getProduct, getSubRecipe }),
    [recipe, getProduct, getSubRecipe],
  );

  const named = resolveAllergens(recipe.allergens);
  const unverified = breakdown.filter((b) => b.needsReview);

  const lineName = (l: (typeof recipe.ingredientLines)[number]) =>
    (l.productId ? getProduct(l.productId)?.name : getSubRecipe(l.subRecipeId ?? "")?.name) ??
    "Unknown ingredient";

  return (
    <article className="mx-auto max-w-3xl break-after-page last:break-after-auto">
      <header className="flex items-start justify-between gap-6 border-b pb-4">
        <div>
        <h1 className="text-3xl font-semibold">{recipe.name}</h1>
        {/* Text, not badges — §11.3, and a badge prints as a grey lozenge. */}
        <p className="mt-1 text-sm text-muted-foreground">
          {recipe.category} · {recipe.status} · Yields{" "}
          {formatNumber(recipe.portion.yieldQty)} {recipe.portion.yieldUnit}
          {recipe.preparation.prepMinutes !== null && (
            <> · Prep {recipe.preparation.prepMinutes} min</>
          )}
          {recipe.preparation.cookMinutes !== null && (
            <> · Cook {recipe.preparation.cookMinutes} min</>
          )}
        </p>
        <p className="mt-1 text-xs text-muted-foreground" data-testid="sheet-copy">
          {showCosts ? "Manager's copy, with costs" : "Kitchen copy, without costs"}
        </p>
        </div>
        {qrUrl && (
          <figure className="shrink-0 text-center" data-testid="sheet-qr">
            <QrCode text={qrUrl} className="size-24" label={`Code linking to ${recipe.name} in the app`} />
            <figcaption className="mt-1 max-w-24 text-[10px] leading-tight text-muted-foreground">
              Scan for the current version
            </figcaption>
          </figure>
        )}
      </header>

      {/* ── Allergens ─────────────────────────────────────────────────────── */}
      <section className="mt-6" aria-labelledby={`allergens-${recipe.id}`}>
        <h2 id={`allergens-${recipe.id}`} className="text-sm font-semibold uppercase tracking-wide">
          Allergens
        </h2>

        {named.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            None declared. That is not the same as having been checked.
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {named.map((r) => (
              <li key={r.known ? r.definition.id : r.raw} className="flex items-center gap-1.5 text-sm">
                {r.known ? (
                  <>
                    <AllergenGlyph id={r.definition.id} className="size-4" />
                    {/* The written name, always — a code never stands alone. */}
                    <span>{r.definition.name}</span>
                    <span className="text-muted-foreground">({r.definition.code})</span>
                  </>
                ) : (
                  <span>{r.raw}</span>
                )}
              </li>
            ))}
          </ul>
        )}

        {breakdown.length > 0 && (
          <div className="mt-4">
            {/* A grid rather than a list: "contains crustaceans" says whether
                the plate is safe, and a grid says which component to change. */}
            <RecipeAllergenMatrix entity={recipe} />
          </div>
        )}

        {unverified.length > 0 && (
          <p className="mt-3 flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning-soft p-3 text-xs text-foreground/80">
            <TriangleAlert className="mt-0.5 size-3.5 shrink-0 text-status-warning" aria-hidden="true" />
            This sheet is not an allergen declaration while{" "}
            {unverified.length === 1 ? "an ingredient has" : `${unverified.length} ingredients have`}{" "}
            an unverified list.
          </p>
        )}
      </section>

      {/* ── Ingredients ───────────────────────────────────────────────────── */}
      <section className="mt-6" aria-labelledby={`ingredients-${recipe.id}`}>
        <h2 id={`ingredients-${recipe.id}`} className="text-sm font-semibold uppercase tracking-wide">
          Ingredients
        </h2>
        <table className="mt-2 w-full text-sm">
          <thead>
            <tr className="border-b text-left">
              <th scope="col" className="py-1 font-medium">Quantity</th>
              <th scope="col" className="py-1 font-medium">Ingredient</th>
              {showCosts && <th scope="col" className="py-1 text-right font-medium">Cost</th>}
            </tr>
          </thead>
          <tbody>
            {groupLines(recipe.ingredientLines).map((group) => (
              <Fragment key={`${group.start}-${group.label ?? ""}`}>
              {/* The same headings as the editor (0173): a cook reads the card
                  in groups, so the paper shows them; no group, no heading. */}
              {grouped && (
                <tr className="border-b">
                  <th scope="rowgroup" colSpan={showCosts ? 3 : 2} className="pt-3 pb-1 text-left text-xs font-semibold uppercase tracking-wide">
                    {group.label ?? "No group"}
                  </th>
                </tr>
              )}
              {group.lines.map((l) => (
              <tr key={l.id} className="border-b last:border-0">
                <td className="whitespace-nowrap py-1.5 tabular-nums">
                  {formatNumber(l.nettQty)} {l.nettUnit}
                </td>
                <td className="py-1.5">
                  {/* The asterisk convention from §11.3: made in house. On
                      screen it links to that preparation's own sheet, which
                      the footnote has been promising; on paper the link
                      renders as plain text and the footnote still reads. */}
                  {l.subRecipeId ? (
                    <Link
                      to={`/sub-recipes/${l.subRecipeId}/print`}
                      className="underline-offset-4 hover:underline print:no-underline"
                    >
                      {lineName(l)}
                      <span aria-label=" (made in house)">*</span>
                    </Link>
                  ) : (
                    lineName(l)
                  )}
                </td>
                {showCosts && (
                  <td className="py-1.5 text-right tabular-nums">
                    {costText(l.lineCost)}
                  </td>
                )}
              </tr>
              ))}
              {grouped && showCosts && (
                <tr className="border-b">
                  <td colSpan={2} className="py-1 text-right text-xs text-muted-foreground">
                    {group.label ?? "No group"} subtotal
                  </td>
                  <td className="py-1 text-right text-xs font-medium tabular-nums">{costText(group.subtotal)}</td>
                </tr>
              )}
              </Fragment>
            ))}
          </tbody>
        </table>
        {recipe.ingredientLines.some((l) => l.subRecipeId) && (
          <p className="mt-1 text-xs text-muted-foreground">
            * prepared in house — see its own sheet for the method.
          </p>
        )}
      </section>

      {/* ── Method ────────────────────────────────────────────────────────── */}
      <section className="mt-6" aria-labelledby={`method-${recipe.id}`}>
        <h2
          id={`method-${recipe.id}`}
          className="text-sm font-semibold uppercase tracking-wide"
        >
          Method
        </h2>
        {recipe.preparation.method.length === 0 ? (
          // Said plainly rather than left blank: a sheet with an empty method
          // section looks like a printing fault, and someone will assume the
          // steps were lost rather than never written.
          <p className="mt-2 text-sm text-muted-foreground">
            Not written yet.
          </p>
        ) : (
          <ol className="mt-2 space-y-2 text-sm">
            {recipe.preparation.method.map((step, i) => (
              <li key={i} className="flex gap-3">
                <span className="w-5 shrink-0 text-right tabular-nums text-muted-foreground">
                  {i + 1}.
                </span>
                <span className="flex-1">{step}</span>
              </li>
            ))}
          </ol>
        )}
        {/* internalNotes is deliberately absent — the editor promises it stays
            off printed sheets, and this is the sheet. */}
      </section>

      {/* ── Cost and nutrition ────────────────────────────────────────────── */}
      <section className="mt-6 grid gap-6 sm:grid-cols-2 print:grid-cols-1">
        {showCosts && (
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide">Cost</h2>
          <dl className="mt-2 space-y-1 text-sm">
            {[
              ["Ingredients", costText(recipe.pricing.totalCost)],
              ["Waste", costText(recipe.pricing.wasteAmount)],
              ["Inflation", costText(recipe.pricing.inflationAmount)],
              ["Total cost", costText(recipe.pricing.totalCog)],
              ["Menu price (excl. tax)", formatCurrency(recipe.pricing.menuPrice)],
              ["Guest price (incl. tax)", formatCurrency(recipe.pricing.priceInclTax)],
              ["Food cost", canSeeCosts ? formatPercent(recipe.pricing.foodCostPercent) : "—"],
            ].map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4">
                <dt className="text-muted-foreground">{k}</dt>
                <dd className="tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        )}

        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wide">
            Nutrition (per portion)
          </h2>
          {coverage.withData === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">
              Not recorded. None of these ingredients carry nutrition data.
            </p>
          ) : (
            <>
              <dl className="mt-2 space-y-1 text-sm">
                {nutrition &&
                  [
                    ["Calories", `${Math.round(nutrition.kcal)} kcal`],
                    ["Fat", `${formatNumber(nutrition.fatG)} g`],
                    ["Carbohydrate", `${formatNumber(nutrition.carbsG)} g`],
                    ["Protein", `${formatNumber(nutrition.proteinG)} g`],
                  ].map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-4">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="tabular-nums">{v}</dd>
                    </div>
                  ))}
              </dl>
              {coverage.withData < coverage.total && (
                <p className="mt-1 text-xs text-muted-foreground">
                  Based on {coverage.withData} of {coverage.total} ingredients —
                  a minimum, not a total.
                </p>
              )}
            </>
          )}
        </div>
      </section>

    </article>
  );
}
