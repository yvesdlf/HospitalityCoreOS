import { useState, useMemo } from "react";
import { useFieldShown } from "@/stores/venue-store";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import {
  TablePagination,
  usePagination,
} from "@/components/shared/table-pagination";
import { PermissionGate } from "@/components/shared/permission-gate";
import {
  DensityToggle,
  useTableDensity,
} from "@/components/shared/table-density";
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
import { StatusBadge } from "@/components/shared/status-badge";
import { CurrencyDisplay } from "@/components/shared/currency-display";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { RECIPE_STATUSES } from "@/lib/constants";
import { formatWeight } from "@/lib/format";
import { ArrowDown, ArrowUp } from "lucide-react";
import { toast } from "sonner";
import { Checkbox } from "@/components/ui/checkbox";
import { useCanWrite } from "@/components/shared/permission-gate";
import { updateSubRecipeAndCascade } from "@/stores/cascade-actions";
import { sortSubRecipes, type SortDirection, type SubRecipeSortKey } from "@/engine/sub-recipe-index";
import type { RecipeStatus } from "@ccos/shared";

/**
 * Base UI's `Select.Value` renders the raw value unless the root is given an
 * `items` label map — without this the trigger would read "all".
 */
const STATUS_ITEMS: Record<string, string> = {
  all: "All Statuses",
  ...Object.fromEntries(RECIPE_STATUSES.map((s) => [s, s])),
};

export function SubRecipesPage() {
  const navigate = useNavigate();
  const subRecipes = useSubRecipeStore((s) => s.subRecipes);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Derive unique categories from data
  const categories = useMemo(() => {
    const cats = new Set(subRecipes.map((s) => s.category));
    return Array.from(cats).sort();
  }, [subRecipes]);

  const CATEGORY_ITEMS = useMemo<Record<string, string>>(
    () => ({
      all: "All Categories",
      ...Object.fromEntries(categories.map((c) => [c, c])),
    }),
    [categories],
  );

  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  // SRF-006: sorting, and changing the status of several at once.
  const [sortKey, setSortKey] = useState<SubRecipeSortKey>("name");
  const [sortDir, setSortDir] = useState<SortDirection>("asc");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState<string>("");
  const canEdit = useCanWrite();
  const sortBy = (key: SubRecipeSortKey) => {
    if (key === sortKey) setSortDir(sortDir === "asc" ? "desc" : "asc");
    else { setSortKey(key); setSortDir("asc"); }
  };
  const sortHead = (key: SubRecipeSortKey, label: string, right = false) => (
    <TableHead className={right ? "text-right" : undefined}
      aria-sort={sortKey === key ? (sortDir === "asc" ? "ascending" : "descending") : "none"}>
      <button type="button" className="inline-flex items-center gap-1 hover:underline" onClick={() => sortBy(key)}>
        {label}
        {sortKey === key && (sortDir === "asc"
          ? <ArrowUp className="size-3" aria-hidden="true" />
          : <ArrowDown className="size-3" aria-hidden="true" />)}
      </button>
    </TableHead>
  );
  const toggle = (id: string) => {
    const next = new Set(selected);
    if (next.has(id)) next.delete(id); else next.add(id);
    setSelected(next);
  };
  const applyBulk = () => {
    if (!bulkStatus || selected.size === 0) return;
    // One save per preparation, each through the same path the detail page
    // uses, so the database's rules about who may set which status apply to
    // every one of them and the cascade runs for each.
    for (const id of selected) updateSubRecipeAndCascade(id, { status: bulkStatus as RecipeStatus });
    toast.success(`${selected.size} set to ${bulkStatus}`);
    setSelected(new Set());
    setBulkStatus("");
  };
  // "Fields shown" (0183), display only.
  const showCategory = useFieldShown("preparations.category");
  const showBatchYield = useFieldShown("preparations.batch_yield");

  const filtered = useMemo(() => {
    return subRecipes.filter((s) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        !q ||
        s.name.toLowerCase().includes(q) ||
        s.category.toLowerCase().includes(q);
      const matchesCategory =
        categoryFilter === "all" || s.category === categoryFilter;
      const matchesStatus = statusFilter === "all" || s.status === statusFilter;
      return matchesSearch && matchesCategory && matchesStatus;
    });
  }, [subRecipes, searchQuery, categoryFilter, statusFilter]);

  const sorted = useMemo(() => sortSubRecipes(filtered, sortKey, sortDir), [filtered, sortKey, sortDir]);
  const pagination = usePagination(sorted);
  const [density, setDensity] = useTableDensity();

  return (
    <div>
      <PageHeader
        title="Sub Recipes"
        description="Manage reusable preparations and base components"
      >
        <PermissionGate fallbackLabel="View only">
          <Button nativeButton={false} render={<Link to="/sub-recipes/new" />}>
            <Plus className="mr-1 size-4" />
            New Sub Recipe
          </Button>
        </PermissionGate>
      </PageHeader>

      {/* Filter bar */}
      <div className="flex flex-wrap items-center gap-2 pb-4">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search sub recipes..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8"
          />
        </div>
        {showCategory && <Select
          value={categoryFilter}
          onValueChange={(v) => setCategoryFilter(v ?? "all")}
          items={CATEGORY_ITEMS}
        >
          <SelectTrigger aria-label="Filter by category">
            <SelectValue placeholder="Category" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Categories</SelectItem>
            {categories.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>}
        <Select
          value={statusFilter}
          onValueChange={(v) => setStatusFilter(v ?? "all")}
          items={STATUS_ITEMS}
        >
          <SelectTrigger aria-label="Filter by status">
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            {RECIPE_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <DensityToggle value={density} onChange={setDensity} className="ml-auto" />
      </div>

      {/* Sub-recipe table */}
      {filtered.length === 0 ? (
        <div className="flex min-h-[300px] items-center justify-center rounded-lg border border-dashed">
          <p className="text-sm text-muted-foreground">
            {subRecipes.length === 0
              ? "No sub recipes yet. Create your first sub recipe to get started."
              : "No sub recipes match your filters."}
          </p>
        </div>
      ) : (
        <>
          {canEdit && selected.size > 0 && (
            <div role="region" aria-label="Change several at once" className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2 text-sm">
              <span>{selected.size} selected</span>
              <Select value={bulkStatus} onValueChange={(v) => setBulkStatus(v ?? "")}>
                <SelectTrigger aria-label="New status" className="w-44"><SelectValue placeholder="Set status to…" /></SelectTrigger>
                <SelectContent>
                  {RECIPE_STATUSES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
                </SelectContent>
              </Select>
              <Button size="sm" disabled={!bulkStatus} onClick={applyBulk}>Apply</Button>
              <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>Clear</Button>
            </div>
          )}
          <Table stickyHeader density={density}>
            <TableHeader>
              <TableRow>
                {canEdit && (
                  <TableHead className="w-8">
                    <Checkbox
                      aria-label="Select every sub recipe on this page"
                      checked={pagination.pageItems.length > 0 && pagination.pageItems.every((p) => selected.has(p.id))}
                      onCheckedChange={(on) => {
                        const next = new Set(selected);
                        for (const p of pagination.pageItems) { if (on) next.add(p.id); else next.delete(p.id); }
                        setSelected(next);
                      }}
                    />
                  </TableHead>
                )}
                {sortHead("name", "Name")}
                {showCategory && sortHead("category", "Category")}
                {sortHead("status", "Status")}
                {showBatchYield && <TableHead className="text-right">Batch Yield</TableHead>}
                {sortHead("totalCost", "Total Cost", true)}
                {sortHead("costPerUnit", "Cost/Unit", true)}
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagination.pageItems.map((sub) => (
                <TableRow
                  key={sub.id}
                  className="cursor-pointer"
                  onClick={() => navigate(`/sub-recipes/${sub.id}`)}
                >
                  {canEdit && (
                    <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
                      <Checkbox aria-label={`Select ${sub.name}`} checked={selected.has(sub.id)} onCheckedChange={() => toggle(sub.id)} />
                    </TableCell>
                  )}
                  <TableCell className="font-medium">{sub.name}</TableCell>
                  {showCategory && <TableCell className="text-muted-foreground">
                    {sub.category}
                  </TableCell>}
                  <TableCell>
                    <StatusBadge status={sub.status} />
                  </TableCell>
                  {showBatchYield && <TableCell className="text-right tabular-nums">
                    {formatWeight(sub.batchYield.qty, sub.batchYield.unit)}
                  </TableCell>}
                  <TableCell className="text-right">
                    <CurrencyDisplay cost value={sub.totalCost} />
                  </TableCell>
                  <TableCell className="text-right">
                    <CurrencyDisplay cost value={sub.costPerUnit} decimals={4} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          <TablePagination
            page={pagination.page}
            pageCount={pagination.pageCount}
            from={pagination.from}
            to={pagination.to}
            total={pagination.total}
            noun="sub-recipes"
            onPageChange={pagination.setPage}
          />
        </>
      )}
    </div>
  );
}
