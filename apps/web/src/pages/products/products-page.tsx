// ---------------------------------------------------------------------------
// Products list page
// ---------------------------------------------------------------------------

import { useEffect, useState, useMemo } from "react";
import { useFieldShown } from "@/stores/venue-store";
import { toast } from "sonner";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Plus, Search, Download, Printer } from "lucide-react";
import type { Product } from "@ccos/shared";

import { PageHeader } from "@/components/layout/page-header";
import { BarcodeScanButton } from "@/components/products/barcode-scanner";
import { fetchBarcodeIndex } from "@/data/labels";
import { isBarcodeLike, searchProducts } from "@/engine/product-search";
import { isSupabaseConfigured } from "@/lib/supabase";
import { PermissionGate } from "@/components/shared/permission-gate";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { AllergenReviewFlag } from "@/components/shared/allergen-review-notice";
import {
  TablePagination,
  usePagination,
} from "@/components/shared/table-pagination";
import {
  DensityToggle,
  useTableDensity,
} from "@/components/shared/table-density";
import { PriceImportDialog } from "@/components/products/price-import-dialog";
import { UsdaImportDialog } from "@/components/products/usda-import-dialog";
import { WorkbookImportDialog } from "@/components/products/workbook-import-dialog";
import { toCsv, downloadCsv, datedFilename } from "@/lib/csv";
import { printHtml } from "@/lib/print";
import { describeFilters, productListHtml } from "@/lib/product-report";
import { formatCurrency } from "@/lib/format";
import { useCanSeeCosts } from "@/components/shared/hidden-cost";
import { useAuthStore } from "@/stores/auth-store";
import { activeOnly } from "@/lib/archive";
import { useProductStore } from "@/stores/product-store";
import { PRODUCT_CATEGORIES, PRODUCT_STATUSES } from "@/lib/constants";
import { formatPercent } from "@/lib/format";
import { cn } from "@/lib/utils";

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatPacking(p: Product["packing"]): string {
  return `${p.packQty} ${p.packUnit} × ${p.unitsPerPack.toLocaleString()} ${p.unitsPerPackUnit}`;
}

/**
 * Yield colouring via semantic tokens (Design Bible §3.1) — no palette classes
 * and no `dark:` variants, since the tokens re-derive per theme. The figure is
 * always written out, so colour stays supplementary (§4).
 */
function yieldColor(yieldPct: number): string {
  if (yieldPct < 80) return "text-status-danger";
  if (yieldPct < 90) return "text-status-warning";
  return "";
}

/**
 * Base UI's `Select.Value` renders the raw value unless the root is given an
 * `items` label map — without these the triggers would read "__all__".
 */
const CATEGORY_ITEMS: Record<string, string> = {
  __all__: "All Categories",
  ...Object.fromEntries(PRODUCT_CATEGORIES.map((c) => [c, c])),
};

const STATUS_ITEMS: Record<string, string> = {
  __all__: "All Statuses",
  ...Object.fromEntries(PRODUCT_STATUSES.map((s) => [s, s])),
};

// ── Component ────────────────────────────────────────────────────────────────

export function ProductsPage() {
  const products = useProductStore((s) => s.products);
  const navigate = useNavigate();

  // Filter state. Seeded from the URL so a link can point at a subset — the
  // dashboard's "allergens to verify" sends people to ?review=1, and a filter
  // that quietly ignored the query would make that link a lie.
  const [params] = useSearchParams();
  // Where the workbook import puts its history and preview: below the header, not in its button row.
  const [importSlot, setImportSlot] = useState<HTMLDivElement | null>(null);
  const [search, setSearch] = useState(() => params.get("search") ?? "");
  const [barcodes, setBarcodes] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    // A search still works without it; only a barcode would find nothing.
    fetchBarcodeIndex().then(setBarcodes, () => undefined);
  }, []);
  const [category, setCategory] = useState<string>(
    () => params.get("category") ?? "__all__",
  );
  const [status, setStatus] = useState<string>(
    () => params.get("status") ?? "__all__",
  );
  // Not a Select like the others: it is a single yes/no cut the dashboard
  // links to, and adding it to the status dropdown would conflate "is this
  // ingredient in use" with "has anyone read its label".
  const [reviewOnly, setReviewOnly] = useState(() => params.get("review") === "1");
  // SRS RCP-FUNC-006 AC5: hidden by default, reachable on request.
  const [showArchived, setShowArchived] = useState(
    () => params.get("archived") === "1",
  );

  // "Fields shown" (0183), display only: the values are still on each product.
  const showCategory = useFieldShown("products.category");
  const showBrand = useFieldShown("products.brand");
  const showSupplier = useFieldShown("products.supplier");
  const showPack = useFieldShown("products.pack");
  const showYield = useFieldShown("products.yield");
  const hiddenCount = [showCategory, showSupplier, showPack, showYield].filter((v) => !v).length;

  // Filtered list
  const filtered = useMemo(() => {
    let result = products;

    if (search) result = searchProducts(result, search, barcodes);

    if (category !== "__all__") {
      result = result.filter((p) => p.category === category);
    }

    if (status !== "__all__") {
      result = result.filter((p) => p.status === status);
    }

    if (reviewOnly) {
      result = result.filter((p) => p.allergensNeedReview);
    }

    // Unless explicitly asked for, or unless the status filter is already
    // pointed at them — otherwise picking DISCONTINUED would return nothing.
    if (!showArchived && status !== "DISCONTINUED") {
      result = activeOnly(result);
    }

    return result;
  }, [products, search, barcodes, category, status, reviewOnly, showArchived]);

  const canSeeCosts = useCanSeeCosts();
  const venueName = useAuthStore((s) => s.activeOrg?.name) ?? "";
  const filters = { search, category, status, reviewOnly, showArchived };
  const filterWords = describeFilters(filters);

  /*
   * PRD-007: the same list as a printable document, which the browser's
   * print dialog saves as a PDF. It follows "Fields shown", unlike the CSV:
   * the PDF is a view of this screen, the CSV is a file the importer reads
   * back and so keeps the importer's columns.
   */
  function exportPdf() {
    const ok = printHtml(
      productListHtml(filtered, filters, {
        venueName,
        generatedAt: new Date().toLocaleString(),
        columns: { category: showCategory, supplier: showSupplier, pack: showPack, yield: showYield, cost: canSeeCosts },
        formatCost: (p) => formatCurrency(p.cost.nettPricePerUnit, undefined, 4),
        formatPack: (p) => formatPacking(p.packing),
      }),
    );
    if (!ok) toast.error("The browser blocked the print window", { description: "Allow pop-ups for this site and try again." });
  }

  const pagination = usePagination(filtered);
  const [density, setDensity] = useTableDensity();

  /*
   * The other half of the round trip: export, edit in Excel, import back.
   * Column headers are the ones the importer looks for, so a file that leaves
   * here can come back without being reshaped — an export whose own format the
   * import rejects would be a strange thing to ship.
   */
  function exportCsv() {
    downloadCsv(
      datedFilename("ccos-products"),
      toCsv(
        ["Name", "Brand", "Category", "Supplier", "Unit", "Unit cost",
         "Yield %", "Status", "Allergens", "Allergens to verify",
         // Exported so the round trip can bring nutrition back in: nobody is
         // going to type it into a thousand forms.
         "Kcal", "Fat g", "Carbs g", "Protein g", "Sodium mg"],
        filtered.map((p) => [
          p.name,
          p.brand,
          p.category,
          p.supplier,
          p.packing.totalUnit,
          // Without Costs this arrives as 0 (IAM-003), and a 0 in a file
          // that goes back through the importer is a price, so it is blank.
          canSeeCosts ? p.cost.grossPricePerUnit : "",
          p.yield_.yieldPercent,
          p.status,
          p.allergens.join("; "),
          p.allergensNeedReview ? "Yes" : "",
          p.nutrition.kcal,
          p.nutrition.fatG,
          p.nutrition.carbsG,
          p.nutrition.proteinG,
          p.nutrition.sodiumMg,
        ]),
      ),
    );
  }

  return (
    <div>
      <PageHeader
        title="Products"
        description="Manage your ingredient catalog and supplier pricing"
      >
        {/* Outside the gate: exporting is a read. */}
        <Button
          variant="outline"
          onClick={exportCsv}
          disabled={filtered.length === 0}
        >
          <Download className="mr-1 size-4" aria-hidden="true" />
          Export CSV
        </Button>
        <Button variant="outline" onClick={exportPdf} disabled={filtered.length === 0}>
          <Printer className="mr-1 size-4" aria-hidden="true" />
          Print / PDF
        </Button>
        <PermissionGate fallbackLabel="View only">
          <PriceImportDialog />
          <UsdaImportDialog />
          <WorkbookImportDialog panelSlot={importSlot} />
          <Button nativeButton={false} render={<Link to="/products/new" />}>
            <Plus className="mr-1 size-4" />
            New Product
          </Button>
        </PermissionGate>
      </PageHeader>
      <div ref={setImportSlot} />

      {/* ── Filter bar ──────────────────────────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="relative w-full max-w-xs">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search products or barcode..."
            aria-label="Search products"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <BarcodeScanButton onCode={setSearch} />

        {/* Category filter */}
        {showCategory && <Select
          value={category}
          onValueChange={(val) => setCategory(val ?? "__all__")}
          items={CATEGORY_ITEMS}
        >
          <SelectTrigger className="w-[160px]" aria-label="Filter by category">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Categories</SelectItem>
            {PRODUCT_CATEGORIES.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>}

        {/* Status filter */}
        <Select
          value={status}
          onValueChange={(val) => setStatus(val ?? "__all__")}
          items={STATUS_ITEMS}
        >
          <SelectTrigger className="w-[140px]" aria-label="Filter by status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All Statuses</SelectItem>
            {PRODUCT_STATUSES.map((s) => (
              <SelectItem key={s} value={s}>
                {s}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        {/* Allergen review cut. Rendered as a control rather than applied
            invisibly from the URL: arriving from the dashboard into a filtered
            list with nothing to switch off is a dead end. */}
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={reviewOnly}
            onChange={(e) => setReviewOnly(e.target.checked)}
          />
          Allergens to verify
        </label>

        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4"
            checked={showArchived}
            onChange={(e) => setShowArchived(e.target.checked)}
          />
          Show archived
        </label>

        {/* Count and row height travel together, so that when the bar wraps
            they wrap as one right-hand group rather than the toggle landing
            alone under the search box. */}
        <div className="ml-auto flex items-center gap-3">
          <span className="text-sm text-muted-foreground">
            {filtered.length} product{filtered.length !== 1 ? "s" : ""}
          </span>
          <span className="sr-only" data-testid="product-filters">{filterWords.join("; ")}</span>
          <DensityToggle value={density} onChange={setDensity} />
        </div>
      </div>

      {/* ── Table ───────────────────────────────────────────────────────── */}
      {/* Sticky header: 25 rows is taller than the window, so the column
          names and this filter bar both scrolled away on the page people
          spend the most time reading. */}
      <Table stickyHeader density={density}>
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            {showCategory && <TableHead>Category</TableHead>}
            {showSupplier && <TableHead>Supplier</TableHead>}
            {showPack && <TableHead>Pack</TableHead>}
            <TableHead className="text-right">Unit Cost</TableHead>
            {showYield && <TableHead className="text-right">Yield %</TableHead>}
            <TableHead>Status</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {filtered.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={7 - hiddenCount}
                className="h-24 text-center text-muted-foreground"
              >
                {isBarcodeLike(search)
                  ? `No product carries barcode ${search.trim()}. Add it on the product's page under Barcodes.`
                  : "No products found."}
              </TableCell>
            </TableRow>
          ) : (
            pagination.pageItems.map((product) => (
              <TableRow
                key={product.id}
                className="cursor-pointer"
                onClick={() => navigate(`/products/${product.id}`)}
              >
                {/* Name + brand */}
                <TableCell>
                  <div>
                    <span className="font-medium">{product.name}</span>
                    {showBrand && product.brand && (
                      <span className="block text-xs text-muted-foreground">
                        {product.brand}
                      </span>
                    )}
                  </div>
                </TableCell>

                {/* Category */}
                {showCategory && <TableCell>
                  <Badge variant="secondary">{product.category}</Badge>
                </TableCell>}

                {/* Supplier */}
                {showSupplier && <TableCell>{product.supplier ?? "--"}</TableCell>}

                {/* Pack */}
                {showPack && <TableCell className="tabular-nums">
                  {formatPacking(product.packing)}
                </TableCell>}

                {/* Unit Cost */}
                <TableCell className="text-right">
                  <CurrencyDisplay
                    cost
                    value={product.cost.nettPricePerUnit}
                    decimals={4}
                  />
                </TableCell>

                {/* Yield % */}
                {showYield && <TableCell
                  className={cn(
                    "text-right tabular-nums font-medium",
                    yieldColor(product.yield_.yieldPercent),
                  )}
                >
                  {formatPercent(product.yield_.yieldPercent)}
                </TableCell>}

                {/* Status */}
                <TableCell>
                  <div className="flex items-center gap-1">
                    <StatusBadge status={product.status} />
                    <AllergenReviewFlag
                      count={product.allergensNeedReview ? 1 : 0}
                    />
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <TablePagination
        page={pagination.page}
        pageCount={pagination.pageCount}
        from={pagination.from}
        to={pagination.to}
        total={pagination.total}
        noun="products"
        onPageChange={pagination.setPage}
      />
    </div>
  );
}
