import { useState, useEffect, useMemo } from "react";
import { RecordDocuments, RecordDocumentsUnsaved } from "@/components/shared/record-documents";
import { useCanWriteSection } from "@/stores/access-store";
import { venue } from "@/lib/venue";
import { useParams, useNavigate, Link } from "react-router-dom";
import { CommentsThread } from "@/components/shared/comments-thread";
import { toast } from "sonner";
import { ArrowLeft, Save, Printer, Copy, Columns2, History } from "lucide-react";
import { duplicateRecipe } from "@/engine/recipe-compare";
import type { IngredientLine, RecipeStatus, Preparation, Recipe } from "@ccos/shared";
import { EMPTY_PREPARATION } from "@ccos/shared";
import { useCatalogueLoaded } from "@/hooks/use-catalogue-loaded";
import { PageHeader } from "@/components/layout/page-header";
import { PermissionGate, useCanWrite } from "@/components/shared/permission-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { IngredientLinesTable } from "@/components/recipes/ingredient-lines-table";
import { MethodEditor } from "@/components/recipes/method-editor";
import { CostSummaryPanel } from "@/components/recipes/cost-summary-panel";
import { NutritionPanel } from "@/components/recipes/nutrition-panel";
import { AllergenPanel } from "@/components/recipes/allergen-panel";
import { RecipeAllergenMatrix } from "@/components/recipes/recipe-allergen-matrix";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { AllergenReviewNotice } from "@/components/shared/allergen-review-notice";
import { useAllergenReviews } from "@/hooks/use-allergen-reviews";
import { useRecipeStore } from "@/stores/recipe-store";
import {
  RECIPE_CATEGORIES,
  UNITS,
  DEFAULT_RECIPE_WASTE_PERCENT,
  DEFAULT_RECIPE_INFLATION_PERCENT,
  DEFAULT_TAX_PERCENT,
} from "@/lib/constants";
import {
  calculateRecipeTotalCost,
  calculatePercentAmount,
  calculateTotalCog,
  calculatePriceInclTax,
  calculateFoodCostPercent,
  calculateContributionMargin,
  calculateGrossProfitPercent,
} from "@/engine/cost-engine";
import {
  deriveRecipeNutrition,
  deriveAllergens,
  withDeclared,
  deriveDietaryFlags,
} from "@/engine/nutrition-engine";
import { formatCurrency } from "@/lib/format";
import { COST_DECIMALS } from "@/lib/constants";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { createRecipe, saveRecipe, removeRecipe } from "@/stores/persistence";
import { StatusControl } from "@/components/recipes/status-control";
import { StatusHistory } from "@/components/recipes/status-history";
import { VersionCompare } from "@/components/shared/version-compare";
import { RecipeWhatIfDialog } from "@/components/recipes/recipe-what-if-dialog";
import { RestoreVersionButton, RestoredBanner } from "@/components/shared/restore-version";
import { recipeFromVersion } from "@/data/versions";
import { label as statusLabel } from "@/engine/status-workflow";
import { setRecipeStatus } from "@/data/repository";
import { DeleteEntity } from "@/components/shared/delete-entity";
import { canDeleteRecipe } from "@/engine/deletion";
import { fetchCollections } from "@/data/repository";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Collection } from "@ccos/shared";
import { NumberInput } from "@/components/shared/number-input";

function RecipeDetailForm() {
  const { id } = useParams();
  const canWriteRecipeDocs = useCanWriteSection("RECIPES");
  const navigate = useNavigate();
  const getById = useRecipeStore((s) => s.getById);
  const getProduct = useProductStore((s) => s.getById);
  const getSubRecipe = useSubRecipeStore((s) => s.getById);
  const allProducts = useProductStore((s) => s.products);
  const allSubRecipes = useSubRecipeStore((s) => s.subRecipes);
  const [restored, setRestored] = useState<{ versionNo: number; nextNo: number; leftOut: number } | null>(null);


  const loaded = useCatalogueLoaded();
  const existing = id ? getById(id) : undefined;

  // Redirect if an id was provided but recipe not found
  useEffect(() => {
    // Only once the catalogue has actually arrived. On a fresh page load the
    // stores are empty for a moment, and redirecting then made every deep link
    // bounce to the list.
    if (id && !existing && loaded) {
      navigate("/recipes", { replace: true });
    }
  }, [id, existing, loaded, navigate]);

  // Local form state
  const [name, setName] = useState(existing?.name ?? "");
  const [category, setCategory] = useState(
    existing?.category ?? RECIPE_CATEGORIES[0].value,
  );
  const [status, setStatus] = useState<RecipeStatus>(
    existing?.status ?? "NEW",
  );
  const [yieldQty, setYieldQty] = useState(existing?.portion.yieldQty ?? 1);
  const [yieldUnit, setYieldUnit] = useState(
    existing?.portion.yieldUnit ?? "por",
  );
  const [menuPrice, setMenuPrice] = useState(
    existing ? parseFloat(existing.pricing.menuPrice) : 0,
  );
  const [wastePercent, setWastePercent] = useState(
    existing?.wastePercent ?? DEFAULT_RECIPE_WASTE_PERCENT,
  );
  const [inflationPercent, setInflationPercent] = useState(
    existing?.inflationPercent ?? DEFAULT_RECIPE_INFLATION_PERCENT,
  );
  const [taxPercent, setTaxPercent] = useState(
    existing?.taxPercent ?? DEFAULT_TAX_PERCENT,
  );
  // A viewer is offered nothing that adds, removes or reorders (IAM-008).
  const canEdit = useCanWrite();
  const [lines, setLines] = useState<IngredientLine[]>(
    existing?.ingredientLines ?? [],
  );

  // Recomputed as lines change rather than read from the saved recipe, so
  // adding an unverified ingredient warns immediately instead of after a save.
  const allergenReviews = useAllergenReviews(lines);

  const [preparation, setPreparation] = useState<Preparation>(
    existing?.preparation ?? EMPTY_PREPARATION,
  );

  const isNew = !id;

  // A dish is a leaf in the cost chain, so only a printed pack holds it.
  const [collections, setCollections] = useState<Collection[]>([]);
  const [declaredAllergens, setDeclaredAllergens] = useState<string[]>(
    existing?.declaredAllergens ?? [],
  );
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    fetchCollections().then(setCollections).catch(() => setCollections([]));
  }, []);
  const verdict = useMemo(() => canDeleteRecipe(id ?? "", collections), [id, collections]);

  const hrefFor = (kind: string, id: string) =>
    kind === "recipe"
      ? `/recipes/${id}`
      : kind === "collection"
        ? "/collections"
        : `/sub-recipes/${id}`;

  /*
   * The recipe as currently edited, so the workflow checks the price and
   * method in the form rather than the ones last written. Someone who has just
   * typed a price should not be told the dish has none.
   */
  const liveRecipe = {
    name,
    status,
    ingredientLines: lines,
    preparation,
    pricing: { ...(existing?.pricing ?? {}), menuPrice: String(menuPrice) },
  } as Partial<Recipe>;

  async function handleStatusChange(to: RecipeStatus, note?: string) {
    const from = status;
    setStatus(to);
    if (!id) return;
    if (!isSupabaseConfigured) {
      saveRecipe(id, { status: to });
      toast.success(`Status: ${statusLabel(to)}`);
      return;
    }
    // Awaited: the database refuses a move the workflow does not allow, or an
    // approval by the person who sent it, and the screen must not show a
    // status that was never saved.
    try {
      await setRecipeStatus(id, to, note);
      useRecipeStore.getState().update(id, { status: to });
      toast.success(`Status: ${statusLabel(to)}`);
    } catch (err) {
      setStatus(from);
      toast.error("Status not changed", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Recipe name is required");
      return;
    }

    const totalCost = calculateRecipeTotalCost(lines);
    const wasteAmount = calculatePercentAmount(totalCost, wastePercent);
    const inflationAmount = calculatePercentAmount(totalCost, inflationPercent);
    const totalCog = calculateTotalCog(totalCost, wastePercent, inflationPercent);
    const priceInclTax = calculatePriceInclTax(menuPrice, taxPercent);
    const foodCostPercent = calculateFoodCostPercent(totalCog, menuPrice);
    const grossProfit = calculateContributionMargin(menuPrice, totalCog);
    const grossProfitPercent = calculateGrossProfitPercent(menuPrice, totalCog);

    // One derivation shared with the nutrition panel.
    const sources = { getProduct, getSubRecipe };
    const derivedNutrition = deriveRecipeNutrition(lines, yieldQty, sources);
    const derivedAllergens = withDeclared(deriveAllergens(lines, sources), declaredAllergens);

    const recipeData = {
      name: name.trim(),
      category,
      status,
      ingredientLines: lines,
      portion: { yieldQty, yieldUnit },
      pricing: {
        menuPrice: menuPrice.toFixed(2),
        priceInclTax: priceInclTax.toFixed(2),
        totalCost: totalCost.toFixed(2),
        wasteAmount: wasteAmount.toFixed(2),
        inflationAmount: inflationAmount.toFixed(2),
        totalCog: totalCog.toFixed(2),
        grossProfit: grossProfit.toFixed(2),
        grossProfitPercent: grossProfitPercent.toDecimalPlaces(1).toNumber(),
        foodCostPercent: foodCostPercent.toDecimalPlaces(1).toNumber(),
        currency: venue().currency,
      },
      wastePercent,
      inflationPercent,
      taxPercent,
      // Derived, not carried. Reusing the previous values here meant the
      // nutrition panel showed live figures while the old ones were saved.
      nutritionPerPortion: derivedNutrition,
      allergens: derivedAllergens,
      declaredAllergens,
      // Worked out by the database from the lines when the save commits (0171).
      mayContain: existing?.mayContain ?? [],
      // Author-written, so it is carried rather than derived.
      preparation,
      dietaryFlags: {
        ...deriveDietaryFlags(derivedAllergens),
        // Not inferable from allergens — beef carries none. Author-controlled.
        vegetarian: existing?.dietaryFlags.vegetarian ?? false,
        vegan: existing?.dietaryFlags.vegan ?? false,
      },
      version: existing ? existing.version + 1 : 1,
    };

    if (isNew) {
      try {
        await createRecipe(recipeData);
        toast.success("Recipe created");
      } catch (err) {
        toast.error("Could not create recipe", {
          description: err instanceof Error ? err.message : String(err),
        });
        return;
      }
    } else {
      saveRecipe(id!, recipeData, existing?.version);
      toast.success("Recipe updated");
    }

    navigate("/recipes");
  }

  return (
    <div>
      {restored && <RestoredBanner versionNo={restored.versionNo} nextNo={restored.nextNo} leftOut={restored.leftOut} />}
      <PageHeader title={isNew ? "New Recipe" : name || "Edit Recipe"}>
        {/* Only for a saved recipe: there is nothing to format until it
            exists. */}
        {!isNew && id && (
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to={`/recipes/${id}/print`} />}
          >
            <Printer className="mr-1 size-4" aria-hidden="true" />
            Recipe sheet
          </Button>
        )}
        {!isNew && existing && (
          <Button
            variant="outline"
            nativeButton={false}
            render={<Link to={`/recipes/compare?a=${existing.id}`} />}
          >
            <Columns2 className="mr-1 size-4" aria-hidden="true" />
            Compare dishes
          </Button>
        )}
        {/* yves's fix list: comparing two saved versions of this dish was
            possible, in a card at the foot of the page nobody found. */}
        {!isNew && existing && (
          <Button variant="outline" nativeButton={false} render={<a href="#versions" />}>
            <History className="mr-1 size-4" aria-hidden="true" />
            Versions
          </Button>
        )}
        {!isNew && lines.length > 0 && (
          <RecipeWhatIfDialog lines={lines} products={allProducts} dish={name || "this dish"}
            nameOf={(l) => (l.productId ? getProduct(l.productId)?.name : l.subRecipeId ? getSubRecipe(l.subRecipeId)?.name : null) ?? "Ingredient"}
            wastePercent={Number(wastePercent)} inflationPercent={Number(inflationPercent)}
            menuPrice={Number(menuPrice) > 0 ? Number(menuPrice) : null} />
        )}
        {!isNew && existing && (
          <PermissionGate fallbackLabel="">
            <Button
              variant="outline"
              onClick={async () => {
                // A copy to try a variation on; compared against this one after.
                try {
                  const copy = await createRecipe(
                    duplicateRecipe(existing, useRecipeStore.getState().recipes.map((r) => r.name)),
                  );
                  // The copy is how a variation is tried without touching the
                  // dish on the menu; the comparison is the point of making
                  // it, so it is one click away rather than a search.
                  toast.success(`${copy.name} created`, {
                    description: "A new draft, so the original on the menu is untouched. Change the copy, then compare the two.",
                    action: { label: "Compare", onClick: () => navigate(`/recipes/compare?a=${existing.id}&b=${copy.id}`) },
                    duration: 10000,
                  });
                  navigate(`/recipes/${copy.id}`);
                } catch (err) {
                  toast.error("Could not duplicate the dish", {
                    description: err instanceof Error ? err.message : String(err),
                  });
                }
              }}
            >
              <Copy className="mr-1 size-4" aria-hidden="true" />
              Duplicate
            </Button>
          </PermissionGate>
        )}
        <Button variant="outline" nativeButton={false} render={<Link to="/recipes" />}>
          <ArrowLeft className="mr-1 size-4" />
          Back
        </Button>
        {!isNew && existing && (
          <PermissionGate fallbackLabel="">
            <DeleteEntity
              entityLabel="dish"
              name={existing.name}
              verdict={verdict}
              hrefFor={hrefFor}
              archived={existing.status === "DISCONTINUED"}
              onDelete={async () => {
                await removeRecipe(existing.id);
                toast.success(`${existing.name} deleted`);
                navigate("/recipes");
              }}
              onArchive={async () => {
                saveRecipe(existing.id, { status: "DISCONTINUED" });
                toast.success(`${existing.name} archived`);
                navigate("/recipes");
              }}
            />
          </PermissionGate>
        )}
        <PermissionGate>
          <Button onClick={handleSave}>
            <Save className="mr-1 size-4" />
            Save
          </Button>
        </PermissionGate>
      </PageHeader>

      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Left side: form and ingredient table */}
        <div className="flex-1 space-y-6 min-w-0">
          {/* Top bar fields */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="col-span-2 space-y-1">
              <Label htmlFor="recipe-name">Name</Label>
              <Input
                id="recipe-name"
                placeholder="Recipe name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label>Category</Label>
              <Select value={category} onValueChange={(v) => setCategory(v ?? "")}>
                <SelectTrigger className="w-full" aria-label="Category">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RECIPE_CATEGORIES.map((cat) => (
                    <SelectItem key={cat.value} value={cat.value}>
                      {cat.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="col-span-2 space-y-1">
              {/*
                Not a dropdown of every status. The workflow decides what is
                reachable, and a blocked step says why — SRS RCP-FUNC-006 and
                RCP-BR-009/010.
              */}
              {isNew ? (
                <>
                  <Label>Status</Label>
                  <p className="text-sm text-muted-foreground">
                    Draft — a new recipe starts here.
                  </p>
                </>
              ) : (
                <StatusControl
                  recipe={{ ...existing!, ...liveRecipe }}
                  onChange={handleStatusChange}
                />
              )}
            </div>
            <div className="space-y-1">
              <Label htmlFor="yield-qty">Yield</Label>
              <div className="flex items-center gap-1.5">
                <NumberInput
                  id="yield-qty"
                  min={1}
                  value={yieldQty}
                  onValueChange={(n) =>
                    setYieldQty(n)
                  }
                  className="w-16"
                />
                <Select value={yieldUnit} onValueChange={(v) => setYieldUnit(v ?? "")}>
                  <SelectTrigger className="w-full" aria-label="Unit">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {UNITS.map((u) => (
                      <SelectItem key={u} value={u}>
                        {u}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1">
              <Label htmlFor="menu-price">Menu Price (excl. tax)</Label>
              <NumberInput
                id="menu-price"
                min={0}
                step="0.01"
                value={menuPrice} blankWhenZero
                onValueChange={(n) =>
                  setMenuPrice(n)
                }
              />
            </div>
          </div>

          {/*
            Costing buffers and tax, editable per recipe. They default to the
            venue's own figures — 4% inflation on cost of sales, 21% tax and
            service — but a dish costed differently can override any of them.
            Waste defaults to 0 here because the workbook takes it when costing
            a batch; setting it on both would count the same trim twice.
          */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="space-y-1">
              <Label htmlFor="recipe-waste">Waste %</Label>
              <NumberInput
                id="recipe-waste"
                min={0}
                max={100}
                step="0.5"
                value={wastePercent}
                onValueChange={(n) => setWastePercent(n)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="recipe-inflation">Inflation %</Label>
              <NumberInput
                id="recipe-inflation"
                min={0}
                max={100}
                step="0.5"
                value={inflationPercent}
                onValueChange={(n) =>
                  setInflationPercent(n)
                }
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="recipe-tax">Tax &amp; service %</Label>
              <NumberInput
                id="recipe-tax"
                min={0}
                max={100}
                step="0.5"
                value={taxPercent}
                onValueChange={(n) => setTaxPercent(n)}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Guest price (incl. tax)</Label>
              <div className="flex h-8 items-center rounded-lg border border-input bg-muted/40 px-2.5 text-sm tabular-nums">
                {formatCurrency(menuPrice * (1 + taxPercent / 100), undefined, COST_DECIMALS)}
              </div>
            </div>
          </div>

          {/* Ingredient lines */}
          <div>
            <h2 className="mb-3 text-sm font-medium">Ingredients</h2>
            <IngredientLinesTable lines={lines} onChange={setLines} readOnly={!canEdit} />

          {/* Below the ingredients, because that is the order a sheet reads
              and the order someone writes a recipe in. */}
          <MethodEditor value={preparation} onChange={setPreparation} readOnly={!canEdit} />
          </div>
        </div>

        {/* Right side: cost and nutrition panels */}
        <div className="w-full space-y-4 lg:w-80 lg:sticky lg:top-4 lg:self-start">
          <CostSummaryPanel
            lines={lines}
            menuPrice={menuPrice}
            wastePercent={wastePercent}
            inflationPercent={inflationPercent}
            taxPercent={taxPercent}
            needsRecost={existing?.needsRecost}
          />
          <NutritionPanel lines={lines} portions={yieldQty} />
          <AllergenPanel
            lines={lines}
            declared={declaredAllergens}
            onDeclaredChange={setDeclaredAllergens}
            readOnly={!canEdit}
          />
          {lines.length > 0 && (
            <Card size="sm">
              <CardHeader>
                <CardTitle>Allergens by ingredient</CardTitle>
              </CardHeader>
              <CardContent>
                <RecipeAllergenMatrix entity={{ id: id ?? "new", ingredientLines: lines }} />
              </CardContent>
            </Card>
          )}
          {/* Sits directly under the allergen list, because it is a caveat on
              that list rather than a separate concern. */}
          <AllergenReviewNotice reviews={allergenReviews} />
          {!isNew && id && <StatusHistory recipeId={id} />}
          {!isNew && id && <CommentsThread entityType="RECIPE" entityId={id} />}
          {!isNew && id ? <RecordDocuments parentType="RECIPE" parentId={id} canWrite={canWriteRecipeDocs} /> : <RecordDocumentsUnsaved what="recipe" />}
          {!isNew && id && existing && (
            <VersionCompare entity="recipes" entityId={id} extra={(from, to, latest) => (
              <RestoreVersionButton from={from} to={to} latest={latest} onRestore={(v) => {
                const { recipe: old, leftOut } = recipeFromVersion(v.snapshot, existing, allProducts, allSubRecipes);
                setName(old.name);
                setCategory(old.category);
                setYieldQty(old.portion.yieldQty);
                setYieldUnit(old.portion.yieldUnit);
                setMenuPrice(parseFloat(old.pricing.menuPrice));
                setWastePercent(old.wastePercent);
                setInflationPercent(old.inflationPercent);
                setTaxPercent(old.taxPercent);
                setLines(old.ingredientLines);
                setPreparation(old.preparation ?? EMPTY_PREPARATION);
                setDeclaredAllergens(old.declaredAllergens ?? []);
                setRestored({ versionNo: v.versionNo, nextNo: latest.versionNo + 1, leftOut });
                window.scrollTo({ top: 0, behavior: "smooth" });
              }} />
            )} />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * Waits for the catalogue before mounting the form.
 *
 * The form seeds its fields from the stored entity in `useState` initialisers,
 * which run once. On a deep link those ran while the stores were still empty,
 * so the editor opened blank on a recipe that exists — and saving it reported
 * "name is required" over the top of real data. Remounting on `loaded` is what
 * makes those initialisers see the entity.
 */
export function RecipeDetailPage() {
  const loaded = useCatalogueLoaded();
  const { id } = useParams<{ id: string }>();

  if (id && !loaded) {
    return (
      <p className="py-12 text-center text-sm text-muted-foreground">
        Loading recipe...
      </p>
    );
  }
  return <RecipeDetailForm key={id ?? "new"} />;
}
