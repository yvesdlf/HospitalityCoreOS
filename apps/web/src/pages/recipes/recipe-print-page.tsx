// ---------------------------------------------------------------------------
// Recipe viewer / print view — DOC4 §11.3
// ---------------------------------------------------------------------------
// The route and the controls. The sheet itself is a component, shared with the
// collection printer so twenty of them come out identical to one.
// ---------------------------------------------------------------------------

import { useAuthStore } from "@/stores/auth-store";
import { useParams, Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { RecipeSheet } from "@/components/recipes/recipe-sheet";
import { useRecipeStore } from "@/stores/recipe-store";
import { useNow } from "@/lib/today";
import { VenueLogo } from "@/components/shared/venue-logo";
import { useLocaleStore } from "@/stores/locale-store";
import { useMemo, useState } from "react";
import { scaleRecipe } from "@/engine/recipe-scaling";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { useCanSeeCosts } from "@/components/shared/hidden-cost";
import { recipeUrl } from "@/lib/qr";

export function RecipePrintPage() {
  // Read once rather than during render, and in the reader's own language
  // rather than always Indonesian. "Costs as at" is the line somebody reads
  // off a filed sheet months later, so it should not depend on how many
  // times React happened to render the page.
  // The footer names the venue whose sheet it is: a page found in a folder
  // later should say whose kitchen it came from.
  const venueName = useAuthStore((s) => s.activeOrg?.name) ?? "";
  const printedOn = useNow();
  const locale = useLocaleStore((s) => s.locale);
  const printedOnText = printedOn.toLocaleDateString(locale);

  const { id } = useParams<{ id: string }>();
  const recipe = useRecipeStore((s) => (id ? s.getById(id) : undefined));
  const canSeeCosts = useCanSeeCosts();
  // The kitchen copy first: the sheet that gets pinned up by the pass is the
  // common one, and a manager's copy left on a bench is the one to avoid.
  const [copy, setCopy] = useState<"kitchen" | "manager">("kitchen");
  const withCosts = copy === "manager" && canSeeCosts;

  /*
   * RCP-005. The scale lives in the address, as on the preparation sheet, so
   * a scaled sheet can be printed, bookmarked or sent: ?portions=40,
   * ?spend=150, or ?fc=28 for a food cost target. The two that are about
   * money are offered only to someone who can see costs: a budget scaled to
   * a number of portions would tell the reader what a portion costs.
   */
  const [params, setParams] = useSearchParams();
  const portions = params.get("portions");
  const spend = canSeeCosts ? params.get("spend") : null;
  const fc = canSeeCosts ? params.get("fc") : null;
  const scale = useMemo(() => {
    if (!recipe) return null;
    if (portions) return scaleRecipe(recipe, { portions });
    if (spend) return scaleRecipe(recipe, { spend });
    if (fc) return scaleRecipe(recipe, { targetFoodCostPercent: fc });
    return null;
  }, [recipe, portions, spend, fc]);
  const setScale = (key: string, value: string) =>
    setParams(value ? { [key]: value } : {}, { replace: true });

  if (!recipe) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-muted-foreground">Recipe not found.</p>
        <Link to="/recipes" className="text-sm underline underline-offset-4">
          Back to recipes
        </Link>
      </div>
    );
  }

  return (
    <div>
      {/* Not printed: the controls that put it on paper. */}
      <div className="mx-auto mb-6 flex max-w-3xl items-center justify-between gap-3 print:hidden">
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={`/recipes/${recipe.id}`} />}
        >
          <ArrowLeft className="mr-1 size-4" aria-hidden="true" />
          Back to editor
        </Button>
        <fieldset className="flex items-center gap-4 text-sm">
          <legend className="sr-only">Which copy</legend>
          <label className="flex items-center gap-1.5">
            <input type="radio" name="copy" checked={copy === "kitchen"} onChange={() => setCopy("kitchen")} />
            Kitchen copy
          </label>
          <label className="flex items-center gap-1.5" title={canSeeCosts ? undefined : "Costs are not shared with you"}>
            <input
              type="radio"
              name="copy"
              checked={copy === "manager"}
              disabled={!canSeeCosts}
              onChange={() => setCopy("manager")}
            />
            Manager copy, with costs
          </label>
        </fieldset>
        <Button onClick={() => window.print()}>
          <Printer className="mr-1 size-4" aria-hidden="true" />
          Print
        </Button>
      </div>

      {/* The venue's own mark, where it has one (0128). At the head of the
          sheet rather than in the footer: a logo at the bottom of the last
          page is not whose document this is. */}
      <VenueLogo className="mx-auto mb-4 block max-w-3xl h-12" />

      <form
        className="mx-auto mb-6 flex max-w-3xl flex-wrap items-end gap-3 rounded-lg border p-3 print:hidden"
        aria-label="Scale this dish"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="space-y-1">
          <Label htmlFor="scale-portions">Portions</Label>
          <Input id="scale-portions" type="number" min={0} className="w-24"
            placeholder={String(recipe.portion.yieldQty)}
            value={portions ?? ""} onChange={(e) => setScale("portions", e.target.value)} />
        </div>
        {canSeeCosts && (
          <>
            <span className="pb-2 text-sm text-muted-foreground">or spend</span>
            <div className="space-y-1">
              <Label htmlFor="scale-spend">Budget</Label>
              <Input id="scale-spend" type="number" min={0} className="w-28"
                value={spend ?? ""} onChange={(e) => setScale("spend", e.target.value)} />
            </div>
            <span className="pb-2 text-sm text-muted-foreground">or aim for</span>
            <div className="space-y-1">
              <Label htmlFor="scale-fc">Food cost %</Label>
              <Input id="scale-fc" type="number" min={0} max={100} className="w-24"
                value={fc ?? ""} onChange={(e) => setScale("fc", e.target.value)} />
            </div>
          </>
        )}
        {scale && !scale.ok && (
          <p role="alert" className="w-full text-sm text-status-danger">
            {scale.reason} The sheet below is the recipe as written.
          </p>
        )}
        {scale?.ok && (
          <p className="w-full text-sm" data-testid="scale-summary">
            {scale.factor.toDecimalPlaces(3).toString()} × the recipe,{" "}
            {scale.scaled.portion.yieldQty} {recipe.portion.yieldUnit}
            {canSeeCosts && (
              <>
                , <CurrencyDisplay value={scale.costPerPortion} /> a portion
                {scale.foodCostPercent != null && <>, {scale.foodCostPercent}% food cost</>}
              </>
            )}
            .
            {scale.priceForTarget && (
              <>
                {" "}Or keep the portion and charge <CurrencyDisplay value={scale.priceForTarget} />.
              </>
            )}
          </p>
        )}
      </form>

      {/* Wrapped so the sheet is its parent's last child: the sheet breaks the
          page after itself unless it is last (for collections), and with the
          footer as its sibling that pushed the footer onto a page of its own. */}
      <div><RecipeSheet recipe={scale?.ok ? scale.scaled : recipe} withCosts={withCosts} qrUrl={recipeUrl(window.location.origin, recipe.id)} /></div>

      <footer className="mx-auto mt-8 max-w-3xl border-t pt-3 text-xs text-muted-foreground">
        {/* Printed sheets outlive the prices on them, so the sheet says when it
            was true rather than leaving someone to guess. */}
        {venueName} · {withCosts ? "costs as at" : "printed"} {printedOnText}
      </footer>
    </div>
  );
}
