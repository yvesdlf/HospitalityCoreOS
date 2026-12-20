import { nutritionBreakdown } from "@/engine/nutrition-breakdown";
import { useMemo } from "react";
import type { IngredientLine } from "@ccos/shared";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { useProductStore } from "@/stores/product-store";
import { useVenueStore } from "@/stores/venue-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import {
  deriveRecipeNutrition,
  deriveSubRecipeNutrition,
  nutritionCoverage,
  type NutritionGap,
} from "@/engine/nutrition-engine";
import { formatNumber } from "@/lib/format";
import { NutritionLabelButton } from "@/components/recipes/nutrition-label-dialog";
import { ChefHat } from "lucide-react";
import {
  DEFAULT_REFERENCE,
  per100gFromPortion,
  percentOfReference,
  portionGrams,
  referenceSet,
  withSalt,
  type Nutrient,
  type NutrientValues,
  type ReferenceSet,
} from "@/engine/nutrition-reference";

interface NutritionPanelProps {
  lines: IngredientLine[];
  portions: number;
  /** If true, show "per 100g" instead of "per portion" — requires `batchQty`. */
  per100g?: boolean;
  /** Batch yield quantity — the basis for the per-100g calculation. */
  batchQty?: number;
  /** The batch's unit. Without it the batch is taken to be in grams. */
  batchUnit?: string;
  /** Which reference intakes the percentages are of. The venue's (0179) unless given. */
  referenceCode?: string;
}

export function NutritionPanel({
  lines,
  portions,
  per100g = false,
  batchQty,
  batchUnit,
  referenceCode,
}: NutritionPanelProps) {
  const venueReference = useVenueStore((s) => s.settings.nutritionReference);
  const reference = referenceSet(referenceCode ?? venueReference ?? DEFAULT_REFERENCE);
  const gramsPerPortion = per100g ? null : portionGrams(lines, portions);
  const getProduct = useProductStore((s) => s.getById);
  const getSubRecipe = useSubRecipeStore((s) => s.getById);

  // Same derivation the save handlers use, so the panel can never show one
  // figure while a different one is persisted.
  const nutrition = useMemo(() => {
    const sources = { getProduct, getSubRecipe };
    return per100g
      ? deriveSubRecipeNutrition(lines, batchQty ?? 0, sources, batchUnit)
      : deriveRecipeNutrition(lines, portions, sources);
  }, [lines, portions, per100g, batchQty, batchUnit, getProduct, getSubRecipe]);

  /*
   * Every imported ingredient arrived with no nutrition data, so this panel
   * showed "0 kcal" on a wagyu dish — an absence rendered as a measurement.
   * That is the same failure as a dish claiming to be gluten-free because
   * nobody filled in its allergens, and it is worse here than showing nothing,
   * because a zero looks like an answer.
   */
  const nameOf = (l: IngredientLine) =>
    (l.productId ? getProduct(l.productId)?.name : l.subRecipeId ? getSubRecipe(l.subRecipeId)?.name : undefined) ?? "An ingredient";
  const coverage = useMemo(
    () => nutritionCoverage(lines, { getProduct, getSubRecipe }),
    [lines, getProduct, getSubRecipe],
  );

  /*
   * NUT-006: the bar is energy, not grams. It used to split by weight, which
   * drew a buttery sauce as mostly carbohydrate: a gram of fat carries more
   * than twice the energy of a gram of either of the others.
   */
  const breakdown = useMemo(
    () => nutritionBreakdown(
      lines.map((l) => ({
        ...l,
        name: (l.productId ? getProduct(l.productId)?.name : l.subRecipeId ? getSubRecipe(l.subRecipeId)?.name : null) ?? "Ingredient",
      })),
      { getProduct, getSubRecipe },
    ),
    [lines, getProduct, getSubRecipe],
  );
  const fatPct = breakdown.split?.fatPercent ?? 0;
  const carbsPct = breakdown.split?.carbsPercent ?? 0;
  const proteinPct = breakdown.split?.proteinPercent ?? 0;

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ChefHat className="size-4" />
          Nutrition {per100g ? "(per 100g)" : "(per portion)"}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {coverage.withData === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {coverage.total === 0
              ? "Add ingredients to see nutrition."
              : "Not recorded. None of these ingredients carry nutrition data, so there is nothing to total — this is not a claim that the dish has none."}
            {coverage.total > 0 && <NutritionGaps gaps={coverage.gaps} nameOf={nameOf} />}
          </p>
        ) : (
          <>
            {coverage.withData < coverage.total && (
              // Partial data is still worth showing, but not without saying how
              // partial: a figure covering 2 of 9 ingredients is a floor, not a
              // total, and reads as a total unless it says otherwise.
              <p className="rounded-md bg-status-warning-soft px-3 py-2 text-xs text-foreground/80">
                Based on {coverage.withData} of {coverage.total} ingredients.{" "}
                {coverage.unmeasured > 0 &&
                  `${coverage.unmeasured} ${coverage.unmeasured === 1 ? "is" : "are"} measured by volume or count, which has no weight to read. `}
                {coverage.total - coverage.withData - coverage.unmeasured > 0 &&
                  `${coverage.total - coverage.withData - coverage.unmeasured} ${coverage.total - coverage.withData - coverage.unmeasured === 1 ? "has" : "have"} no nutrition data. `}
                These figures are a minimum.
                <NutritionGaps gaps={coverage.gaps} nameOf={nameOf} />
              </p>
            )}

            {/* Calories highlight */}
            <div className="rounded-lg bg-muted/50 px-3 py-2 text-center">
              <div className="text-2xl font-bold tabular-nums">
                {Math.round(nutrition.kcal)}
              </div>
              <div className="text-xs text-muted-foreground">kcal</div>
            </div>

            {/* Macro bar */}
            <div className="space-y-1.5">
              <div className="flex h-2.5 w-full overflow-hidden rounded-full">
                <div
                  className="bg-chart-5 transition-all"
                  style={{ width: `${fatPct}%` }}
                />
                <div
                  className="bg-chart-2 transition-all"
                  style={{ width: `${carbsPct}%` }}
                />
                <div
                  className="bg-chart-1 transition-all"
                  style={{ width: `${proteinPct}%` }}
                />
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span className="flex items-center gap-1">
                  <span className="inline-block size-2 rounded-full bg-chart-5" />
                  Fat
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block size-2 rounded-full bg-chart-2" />
                  Carbs
                </span>
                <span className="flex items-center gap-1">
                  <span className="inline-block size-2 rounded-full bg-chart-1" />
                  Protein
                </span>
              </div>
            </div>

{breakdown.split && (
              <p className="text-xs text-muted-foreground" data-testid="energy-split">
                Energy from fat {fatPct.toFixed(0)}%, carbohydrate {carbsPct.toFixed(0)}%, protein {proteinPct.toFixed(0)}%
                {" "}(at 9, 4 and 4 kcal a gram; fibre and alcohol are not recorded).
              </p>
            )}

            <details className="text-sm" data-testid="nutrition-by-ingredient">
              <summary className="cursor-pointer text-xs font-medium">Energy by ingredient</summary>
              <ol className="mt-1 space-y-0.5 text-xs">
                {breakdown.ingredients.map((r, k) => (
                  <li key={k} className="flex justify-between gap-2">
                    <span>{r.name}</span>
                    <span className="tabular-nums text-muted-foreground">
                      {r.state === "no-data" ? "no nutrition data"
                        : r.state === "no-weight" ? "no weight to read"
                        : `${Math.round(r.kcal)} kcal · ${r.sharePercent!.toFixed(0)}%`}
                    </span>
                  </li>
                ))}
              </ol>
            </details>

                        <NutritionTable
              perPortion={per100g ? null : withSalt(nutrition)}
              per100g={
                per100g
                  ? withSalt(nutrition)
                  : gramsPerPortion
                    ? per100gFromPortion(withSalt(nutrition), gramsPerPortion)
                    : null
              }
              reference={reference}
            />
            {!per100g && (
              <NutritionLabelButton
                perPortion={nutrition}
                gramsFromIngredients={gramsPerPortion}
                incomplete={coverage.withData < coverage.total}
                defaultFormat="EU_1169"
              />
            )}
            {!per100g && (
              <p className="text-xs text-muted-foreground">
                {gramsPerPortion
                  ? `Per 100 g of the ingredients as weighed (${formatNumber(gramsPerPortion, 0)} g a portion), before any loss in cooking.`
                  : "Per 100 g needs every ingredient's weight; one or more is measured by volume or count."}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}

const ROWS: { key: Nutrient; label: string; unit: string; dp: number }[] = [
  { key: "kcal", label: "Energy", unit: "kcal", dp: 0 },
  { key: "fatG", label: "Fat", unit: "g", dp: 1 },
  { key: "carbsG", label: "Carbohydrate", unit: "g", dp: 1 },
  { key: "proteinG", label: "Protein", unit: "g", dp: 1 },
  { key: "saltG", label: "Salt", unit: "g", dp: 2 },
  { key: "sodiumMg", label: "Sodium", unit: "mg", dp: 0 },
  { key: "vitAMg", label: "Vitamin A", unit: "mg", dp: 2 },
  { key: "vitCMg", label: "Vitamin C", unit: "mg", dp: 1 },
  { key: "calciumMg", label: "Calcium", unit: "mg", dp: 0 },
  { key: "ironMg", label: "Iron", unit: "mg", dp: 1 },
];

/**
 * Per 100 g and per portion side by side, with the percentage of the
 * reference for what a person eats: the portion, or 100 g of a preparation
 * that has no portion. Salt or sodium, whichever the reference set declares,
 * never both, so the table reads like the label it will become.
 */
function NutritionTable({
  per100g,
  perPortion,
  reference,
}: {
  per100g: NutrientValues | null;
  perPortion: NutrientValues | null;
  reference: ReferenceSet;
}) {
  const basis = perPortion ?? per100g;
  const rows = ROWS.filter((r) =>
    r.key === "saltG" || r.key === "sodiumMg" ? r.key === reference.declares : true,
  );
  return (
    <div>
      <table className="w-full text-sm" data-testid="nutrition-table">
        <thead>
          <tr className="border-b border-border text-xs text-muted-foreground">
            <th scope="col" className="py-1 text-left font-medium">Nutrient</th>
            <th scope="col" className="py-1 text-right font-medium">Per 100 g</th>
            {perPortion && <th scope="col" className="py-1 text-right font-medium">Per portion</th>}
            <th scope="col" className="py-1 text-right font-medium">
              {reference.columnLabel}
              {perPortion ? " per portion" : " per 100 g"}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => {
            const pct = basis ? percentOfReference(basis[r.key], r.key, reference) : null;
            return (
              <tr key={r.key} className="border-b border-border/50 last:border-0">
                <th scope="row" className="py-1 text-left font-normal">{r.label}</th>
                <td className="py-1 text-right tabular-nums">
                  {per100g ? `${formatNumber(per100g[r.key], r.dp)} ${r.unit}` : "—"}
                </td>
                {perPortion && (
                  <td className="py-1 text-right tabular-nums">
                    {formatNumber(perPortion[r.key], r.dp)} {r.unit}
                  </td>
                )}
                <td className="py-1 text-right tabular-nums">{pct === null ? "" : `${pct}%`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="mt-1 text-xs text-muted-foreground">{reference.footnote}</p>
    </div>
  );
}

/** Which ingredients to go and fill in, and what each one lacks. */
function NutritionGaps({ gaps, nameOf }: { gaps: NutritionGap<IngredientLine>[]; nameOf: (l: IngredientLine) => string }) {
  if (gaps.length === 0) return null;
  const noData = gaps.filter((g) => g.reason === "NO_DATA").map((g) => nameOf(g.line));
  const noWeight = gaps.filter((g) => g.reason === "NO_WEIGHT").map((g) => `${nameOf(g.line)} (${g.line.nettUnit})`);
  return (
    <span className="mt-1 block text-left" data-testid="nutrition-gaps">
      {noData.length > 0 && <span className="block">No nutrition entered: {noData.join(", ")}. Add it on the product.</span>}
      {noWeight.length > 0 && <span className="block">Measured without a weight: {noWeight.join(", ")}. Enter these in g or kg to count them.</span>}
    </span>
  );
}
