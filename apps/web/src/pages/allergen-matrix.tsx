// ---------------------------------------------------------------------------
// Allergen matrix
// ---------------------------------------------------------------------------
// The dish-by-allergen grid a venue has to be able to produce: every menu item
// down the side, the regulated fourteen across the top, and a mark where they
// meet. This is the artifact that gets printed and pinned up, and the one a
// server reaches for when a guest asks.
//
// Two rules from the Platform Standards Manual, Appendix G, shape it:
//
//   * A code never replaces the written name. The column headers carry codes
//     because a fourteen-column grid has no room for "Cereals containing
//     gluten", so every header states its full name to assistive technology
//     and the page prints a key underneath.
//   * A cell is not blank because we checked and found nothing. It is blank
//     because nothing was declared, which is a different claim. Dishes
//     depending on an unverified ingredient are marked as such rather than
//     being allowed to read as safe.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Printer, Download, TriangleAlert } from "lucide-react";

import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { useRecipeStore } from "@/stores/recipe-store";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { findUnverifiedAllergens } from "@/engine/allergen-review";
import { byAllergen, matrixRows, type MatrixScope } from "@/engine/allergen-matrix";
import { ALLERGEN_SUBSTANCES } from "@/lib/allergens";
import { useAuthStore } from "@/stores/auth-store";
import { PermissionGate } from "@/components/shared/permission-gate";
import { markMatrixIssued } from "@/data/allergen-matrix";
import { venueToday } from "@/lib/today";
import { toast } from "sonner";
import { toCsv, downloadCsv, datedFilename } from "@/lib/csv";
import { AllergenGlyph } from "@/components/shared/allergen-glyph";
import { MatrixIssueBanner } from "@/components/allergens/matrix-issue-banner";
import { isSupabaseConfigured } from "@/lib/supabase";

export function AllergenMatrixPage() {
  const recipes = useRecipeStore((s) => s.recipes);
  const products = useProductStore((s) => s.products);
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);
  const venueName = useAuthStore((s) => s.activeOrg?.name) ?? "";
  const [search, setSearch] = useState("");
  // The printed matrix is a menu document: dishes a guest can order, unless
  // somebody asks for every dish (engine/allergen-matrix.ts says why).
  const [scope, setScope] = useState<MatrixScope>("menu");
  const [view, setView] = useState<"dish" | "allergen">("dish");

  const rows = useMemo(() => {
    return matrixRows(recipes, scope, search).map((row) => ({
      ...row,
      ids: row.contains,
      unverified: findUnverifiedAllergens(row.recipe.ingredientLines, {
        products,
        subRecipes,
      }).length,
    }));
  }, [recipes, products, subRecipes, search, scope]);
  const blocks = useMemo(() => byAllergen(rows), [rows]);

  async function printAndIssue() {
    try {
      await markMatrixIssued();
      window.print();
    } catch (err) {
      toast.error("Not marked as issued", { description: err instanceof Error ? err.message : String(err) });
    }
  }

  const unverifiedTotal = rows.filter((r) => r.unverified > 0).length;

  /*
   * The grid, as a grid. Columns carry the full allergen name rather than the
   * code, because a spreadsheet has no tooltip to hold the legal wording and
   * Appendix G does not let a code stand alone.
   *
   * "Yes"/"" rather than the on-screen bullet: a dot is a rendering choice,
   * and this file will be filtered and sorted by someone who needs the cells
   * to mean something to Excel.
   */
  function exportCsv() {
    downloadCsv(
      datedFilename("ccos-allergen-matrix"),
      toCsv(
        ["Dish", "Category", ...ALLERGEN_SUBSTANCES.map((a) => a.name),
         "Also declared", "Ingredients to verify"],
        rows.map(({ recipe, ids, mayContain, unmapped, unverified }) => [
          recipe.name,
          recipe.category,
          ...ALLERGEN_SUBSTANCES.map((a) => (ids.has(a.id) ? "Yes" : mayContain.has(a.id) ? "May contain" : "")),
          unmapped.join("; "),
          unverified,
        ]),
      ),
    );
  }

  return (
    <div>
      {/* On paper, the page header and toolbars are gone; this says whose
          matrix it is, how current, and what it covers. Branding (logo,
          colours) waits for the branding module, which is on hold. */}
      {/* A div, not a <header>: the print stylesheet hides the app's header
          by element, and took this one with it on the first run. */}
      <div className="mb-4 hidden print:block" data-testid="matrix-print-header">
        <h1 className="text-xl font-semibold">{venueName} · Allergen information</h1>
        <p className="text-sm">
          Printed {venueToday()} · {rows.length} {scope === "menu" ? "dishes on the menu" : "dishes, including some not on the menu"}
          {" "}· the fourteen allergens of EU FIC 1169/2011, Annex II.
        </p>
        <p className="text-sm">
          Re-issue this sheet whenever a dish's allergens change. If in doubt, ask the kitchen before serving.
        </p>
      </div>

      <PageHeader
        title="Allergen matrix"
        description={`${rows.length} ${scope === "menu" ? "dishes on the menu" : "dishes"} against the regulated fourteen (EU FIC 1169/2011)`}
      >
        <Button
          variant="outline"
          onClick={exportCsv}
          disabled={rows.length === 0}
        >
          <Download className="mr-1 size-4" aria-hidden="true" />
          Export CSV
        </Button>
        <Button variant="outline" onClick={() => window.print()}>
          <Printer className="mr-1 size-4" aria-hidden="true" />
          Print or save as PDF
        </Button>
        {isSupabaseConfigured && scope === "menu" && (
          <PermissionGate>
            <Button onClick={printAndIssue}>
              <Printer className="mr-1 size-4" aria-hidden="true" />
              Print and mark as issued
            </Button>
          </PermissionGate>
        )}
      </PageHeader>

      {isSupabaseConfigured && <MatrixIssueBanner />}

      {unverifiedTotal > 0 && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-3 rounded-lg border border-status-warning/40 bg-status-warning-soft p-4 print:hidden"
        >
          <TriangleAlert
            className="mt-0.5 size-4 shrink-0 text-status-warning"
            aria-hidden="true"
          />
          <p className="text-sm">
            <span className="font-medium text-status-warning">
              {unverifiedTotal} {unverifiedTotal === 1 ? "dish depends" : "dishes depend"} on
              an ingredient whose allergens nobody has verified.
            </span>{" "}
            <span className="text-foreground/80">
              Those rows are marked below. This matrix is not a compliance
              record until they are checked —{" "}
              <Link to="/products?review=1" className="underline underline-offset-4">
                review them
              </Link>
              .
            </span>
          </p>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-3 print:hidden">
        <Input
          placeholder="Search dishes or categories..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search the matrix"
          className="max-w-xs"
        />
        <select aria-label="Which dishes" className="h-9 rounded-md border bg-transparent px-2 text-sm"
          value={scope} onChange={(e) => setScope(e.target.value as MatrixScope)}>
          <option value="menu">On the menu</option>
          <option value="all">All dishes, drafts and discontinued too</option>
        </select>
        <select aria-label="Layout" className="h-9 rounded-md border bg-transparent px-2 text-sm"
          value={view} onChange={(e) => setView(e.target.value as "dish" | "allergen")}>
          <option value="dish">By dish</option>
          <option value="allergen">By allergen</option>
        </select>
      </div>

      {view === "allergen" ? (
        <div className="grid gap-3 sm:grid-cols-2 print:grid-cols-2" data-testid="matrix-by-allergen">
          {blocks.map((b) => (
            <section key={b.id} className="break-inside-avoid rounded-lg border p-3" aria-labelledby={`blk-${b.id}`}>
              <h2 id={`blk-${b.id}`} className="flex items-center gap-2 text-sm font-medium">
                <AllergenGlyph id={b.id} className="size-4" />
                {b.name}
              </h2>
              <p className="mt-1 text-sm">
                <span className="font-medium">Contains: </span>
                {b.contains.length === 0 ? <span className="text-muted-foreground">no dish declares it</span> : b.contains.join(", ")}
              </p>
              {b.mayContain.length > 0 && (
                <p className="mt-1 text-sm"><span className="font-medium">May contain: </span>{b.mayContain.join(", ")}</p>
              )}
            </section>
          ))}
        </div>
      ) : (
      <div className="print-landscape">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="min-w-[14rem]">Dish</TableHead>
            <TableHead>Category</TableHead>
            {ALLERGEN_SUBSTANCES.map((a) => (
              <TableHead key={a.id} className="text-center">
                {/*
                  The code is what fits; the name is what counts. Visible text
                  stays abbreviated and the accessible name is spelled out, so
                  a screen reader announces "Cereals containing gluten" rather
                  than the letters G, L, U.
                */}
                <abbr title={a.name} className="no-underline">
                  {/* Icon above the code, both silent to assistive tech: the
                      accessible name below carries the meaning, and Appendix G
                      forbids an icon standing alone. */}
                  <span className="flex flex-col items-center gap-0.5">
                    <AllergenGlyph id={a.id} className="size-3.5" />
                    <span aria-hidden="true">{a.code}</span>
                  </span>
                  <span className="sr-only">{a.name}</span>
                </abbr>
              </TableHead>
            ))}
            <TableHead>Notes</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableCell colSpan={ALLERGEN_SUBSTANCES.length + 3} className="h-24 text-center text-muted-foreground">
              No dishes match.
            </TableCell>
          ) : (
            rows.map(({ recipe, ids, mayContain, unmapped, unverified }) => (
              <TableRow key={recipe.id}>
                <TableCell className="font-medium">
                  <Link
                    to={`/recipes/${recipe.id}`}
                    className="underline-offset-4 hover:underline"
                  >
                    {recipe.name}
                  </Link>
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {recipe.category}
                </TableCell>

                {ALLERGEN_SUBSTANCES.map((a) => {
                  const present = ids.has(a.id);
                  const may = mayContain.has(a.id);
                  return (
                    <TableCell key={a.id} className="text-center" data-testid={may ? "cell-may" : undefined}>
                      {/*
                        Text, not a coloured dot. A printed grid is often
                        photocopied in black and white, and §4 forbids meaning
                        carried by colour in any case. Absence is announced too
                        — a screen reader reading a row of silence cannot tell
                        an empty cell from one it skipped.
                      */}
                      {present ? (
                        <AllergenGlyph id={a.id} className="mx-auto size-4 text-status-danger" />
                      ) : may ? (
                        // Written, not a lighter icon: a photocopy loses shades.
                        <span aria-hidden="true" className="text-[10px] font-medium uppercase">may</span>
                      ) : (
                        <span aria-hidden="true" className="text-muted-foreground">
                          –
                        </span>
                      )}
                      <span className="sr-only">
                        {present ? `Contains ${a.name}` : may ? `May contain ${a.name}` : `No ${a.name} declared`}
                      </span>
                    </TableCell>
                  );
                })}

                <TableCell className="text-xs">
                  {unverified > 0 && (
                    <span className="mr-2 font-medium text-status-warning">
                      {unverified} to verify
                    </span>
                  )}
                  {unmapped.length > 0 && (
                    <span className="text-muted-foreground">
                      Also declared: {unmapped.join(", ")}
                    </span>
                  )}
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      </div>
      )}

      {/* The key. Appendix G requires the full name to be reachable in the
          same view as the code — including on paper, where a tooltip is not. */}
      <section className="mt-6" aria-labelledby="allergen-key">
        <h2 id="allergen-key" className="mb-2 text-sm font-medium">
          Key
        </h2>
        <dl className="grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2 lg:grid-cols-3">
          {ALLERGEN_SUBSTANCES.map((a) => (
            <div key={a.id} className="flex gap-2">
              <dt className="flex w-14 shrink-0 items-center gap-1.5 font-medium">
                <AllergenGlyph id={a.id} className="size-3.5" />
                {a.code}
              </dt>
              <dd className="text-muted-foreground">
                {a.name}
                {a.note && <span className="block">{a.note}</span>}
              </dd>
            </div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted-foreground">
          An allergen icon means the dish contains it; MAY means the kitchen cannot rule out traces
          (precautionary, not an ingredient); – means not declared. Allergens are inherited from ingredients
          and preparations. A blank cell means nothing was declared, which is
          not the same as having been checked.
        </p>
      </section>
    </div>
  );
}
