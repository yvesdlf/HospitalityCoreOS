// ---------------------------------------------------------------------------
// Recipe viewer / print view — DOC4 §11.3
// ---------------------------------------------------------------------------
// The route and the controls. The sheet itself is a component, shared with the
// collection printer so twenty of them come out identical to one.
// ---------------------------------------------------------------------------

import { useAuthStore } from "@/stores/auth-store";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import { RecipeSheet } from "@/components/recipes/recipe-sheet";
import { useRecipeStore } from "@/stores/recipe-store";
import { useNow } from "@/lib/today";
import { VenueLogo } from "@/components/shared/venue-logo";
import { useLocaleStore } from "@/stores/locale-store";
import { useState } from "react";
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

      {/* Wrapped so the sheet is its parent's last child: the sheet breaks the
          page after itself unless it is last (for collections), and with the
          footer as its sibling that pushed the footer onto a page of its own. */}
      <div><RecipeSheet recipe={recipe} withCosts={withCosts} qrUrl={recipeUrl(window.location.origin, recipe.id)} /></div>

      <footer className="mx-auto mt-8 max-w-3xl border-t pt-3 text-xs text-muted-foreground">
        {/* Printed sheets outlive the prices on them, so the sheet says when it
            was true rather than leaving someone to guess. */}
        {venueName} · {withCosts ? "costs as at" : "printed"} {printedOnText}
      </footer>
    </div>
  );
}
