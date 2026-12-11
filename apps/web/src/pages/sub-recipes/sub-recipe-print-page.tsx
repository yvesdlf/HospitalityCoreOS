// ---------------------------------------------------------------------------
// Sub-recipe print view
// ---------------------------------------------------------------------------
// The route and the controls; the sheet itself is a component, so a prep pack
// printing twenty preparations comes out identical to one.
// ---------------------------------------------------------------------------

import { useAuthStore } from "@/stores/auth-store";
import { useMemo } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { scaleSubRecipe } from "@/engine/batch-scaling";
import { SubRecipeSheet } from "@/components/sub-recipes/sub-recipe-sheet";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { useCatalogueLoaded } from "@/hooks/use-catalogue-loaded";
import { useNow } from "@/lib/today";
import { VenueLogo } from "@/components/shared/venue-logo";
import { useLocaleStore } from "@/stores/locale-store";

export function SubRecipePrintPage() {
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
  const loaded = useCatalogueLoaded();
  const subRecipe = useSubRecipeStore((s) => (id ? s.getById(id) : undefined));

  /*
   * The scale lives in the address (?x=2, or ?make=3&unit=kg), so a scaled
   * sheet can be printed, bookmarked or sent, and reloading keeps it.
   */
  const [params, setParams] = useSearchParams();
  const x = params.get("x");
  const make = params.get("make");
  const makeUnit = params.get("unit") ?? subRecipe?.batchYield.unit ?? "";
  const scale = useMemo(() => {
    if (!subRecipe) return null;
    if (make) return scaleSubRecipe(subRecipe, { make, unit: makeUnit });
    if (x && x !== "1") return scaleSubRecipe(subRecipe, { multiplier: x });
    return null;
  }, [subRecipe, x, make, makeUnit]);
  const setScale = (next: Record<string, string>) => setParams(next, { replace: true });

  // Not "not found" until the catalogue has actually arrived — otherwise a
  // deep link reports a missing preparation that exists.
  if (!loaded) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Loading preparation...
      </p>
    );
  }

  if (!subRecipe) {
    return (
      <div className="py-12 text-center">
        <p className="text-sm text-muted-foreground">Preparation not found.</p>
        <Link to="/sub-recipes" className="text-sm underline underline-offset-4">
          Back to sub recipes
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mx-auto mb-6 flex max-w-3xl items-center justify-between gap-3 print:hidden">
        <Button
          variant="outline"
          nativeButton={false}
          render={<Link to={`/sub-recipes/${subRecipe.id}`} />}
        >
          <ArrowLeft className="mr-1 size-4" aria-hidden="true" />
          Back to editor
        </Button>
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
        aria-label="Scale this batch"
        onSubmit={(e) => e.preventDefault()}
      >
        <div className="space-y-1">
          <Label htmlFor="scale-x">Times the recipe</Label>
          <Input
            id="scale-x"
            type="number"
            min={0}
            step="0.1"
            className="w-28"
            value={make ? "" : (x ?? "1")}
            onChange={(e) => setScale(e.target.value ? { x: e.target.value } : {})}
          />
        </div>
        <span className="pb-2 text-sm text-muted-foreground">or make</span>
        <div className="space-y-1">
          <Label htmlFor="scale-make">Quantity</Label>
          <Input
            id="scale-make"
            type="number"
            min={0}
            className="w-28"
            value={make ?? ""}
            onChange={(e) =>
              setScale(e.target.value ? { make: e.target.value, unit: makeUnit } : {})
            }
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="scale-unit">Unit</Label>
          <Input
            id="scale-unit"
            className="w-20"
            value={makeUnit}
            onChange={(e) => setScale({ ...(make ? { make } : {}), unit: e.target.value })}
          />
        </div>
        {scale && !scale.ok && (
          <p role="alert" className="w-full text-sm text-status-danger">
            {scale.reason} The sheet below is the recipe's own batch.
          </p>
        )}
      </form>

      {/* Wrapped so the sheet is its parent's last child and does not push the
          footer onto a page of its own (see the recipe print page). */}
      <div><SubRecipeSheet
        subRecipe={scale?.ok ? scale.scaled : subRecipe}
        scaledFrom={
          scale?.ok
            ? {
                factor: scale.factor.toDecimalPlaces(3).toString(),
                qty: subRecipe.batchYield.qty,
                unit: subRecipe.batchYield.unit,
              }
            : undefined
        }
      /></div>

      <footer className="mx-auto mt-8 max-w-3xl border-t pt-3 text-xs text-muted-foreground">
        {venueName} · costs as at {printedOnText}
      </footer>
    </div>
  );
}
