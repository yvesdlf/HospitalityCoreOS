import { useMemo } from "react";
import type { IngredientLine } from "@ccos/shared";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { AllergenPanelList } from "@/components/shared/allergen-badges";
import { deriveAllergens, deriveMayContain, withDeclared } from "@/engine/nutrition-engine";
import { ALLERGEN_SUBSTANCES, allergenNames, resolveAllergen } from "@/lib/allergens";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { TriangleAlert } from "lucide-react";

/**
 * Allergens the ingredients bring, plus any a chef added by hand.
 *
 * Derived from the live lines rather than the saved record, so adding an
 * ingredient surfaces its allergens immediately — the same derivation the save
 * handler uses, so what is shown is what will be stored.
 *
 * A chef can add an allergen no ingredient brings (fish from a shared fryer)
 * and take it off again. What an ingredient brings cannot be unticked here:
 * its box is ticked and disabled, because the database refuses taking it off
 * (0175) and the place to change it is the ingredient's own declaration.
 */
export function AllergenPanel({
  lines,
  declared = [],
  onDeclaredChange,
  readOnly = false,
}: {
  lines: IngredientLine[];
  declared?: string[];
  onDeclaredChange?: (next: string[]) => void;
  readOnly?: boolean;
}) {
  const getProduct = useProductStore((s) => s.getById);
  const getSubRecipe = useSubRecipeStore((s) => s.getById);

  const fromLines = useMemo(
    () => deriveAllergens(lines, { getProduct, getSubRecipe }),
    [lines, getProduct, getSubRecipe],
  );
  const allergens = useMemo(() => withDeclared(fromLines, declared), [fromLines, declared]);
  const mayContain = useMemo(
    () => deriveMayContain(lines, { getProduct, getSubRecipe }),
    [lines, getProduct, getSubRecipe],
  );

  const declaredIds = new Set(
    declared.map((d) => {
      const r = resolveAllergen(d);
      return r.known ? r.definition.id : r.raw;
    }),
  );
  const toggle = (id: string) =>
    onDeclaredChange?.(
      declaredIds.has(id) ? [...declaredIds].filter((d) => d !== id) : [...declaredIds, id],
    );
  const addedByHand = allergenNames([...declaredIds].filter((d) => !fromLines.includes(d)));

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TriangleAlert className="size-4" />
          Allergens
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <AllergenPanelList allergens={allergens} />
        {addedByHand.length > 0 && (
          <p className="text-sm" data-testid="declared-note">
            <span className="font-medium">Added by the chef:</span> {addedByHand.join(", ")}
          </p>
        )}
        {mayContain.length > 0 && (
          <p className="text-sm">
            <span className="font-medium">May contain traces of:</span>{" "}
            {allergenNames(mayContain).join(", ")}
          </p>
        )}
        {onDeclaredChange && !readOnly && (
          <details className="rounded-md border border-border p-2 text-sm">
            <summary className="cursor-pointer font-medium">Add an allergen by hand</summary>
            <fieldset className="mt-2 grid grid-cols-1 gap-1">
              <legend className="sr-only">Allergens added by the chef</legend>
              {ALLERGEN_SUBSTANCES.map((a) => {
                const inherited = fromLines.includes(a.id);
                return (
                  <label key={a.id} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      className="size-4"
                      checked={inherited || declaredIds.has(a.id)}
                      disabled={inherited}
                      onChange={() => toggle(a.id)}
                    />
                    <span>
                      {a.name}
                      {inherited && <span className="text-muted-foreground"> (from an ingredient)</span>}
                    </span>
                  </label>
                );
              })}
            </fieldset>
          </details>
        )}
        <p className="text-xs text-muted-foreground">
          Inherited from the ingredients and any nested sub-recipe, under the
          EU/UK 14 profile, plus any the chef added. Declarations follow the
          source ingredients — review them before publishing anything a guest
          will read.
        </p>
      </CardContent>
    </Card>
  );
}
