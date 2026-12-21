import type { IngredientLine } from "@ccos/shared";
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useProductStore } from "@/stores/product-store";
import { useSubRecipeStore } from "@/stores/sub-recipe-store";
import { calculateLineCost } from "@/engine/cost-engine";
import { HiddenCost, useCanSeeCosts } from "@/components/shared/hidden-cost";
import { formatCurrency, formatNumber } from "@/lib/format";
import { COST_DECIMALS } from "@/lib/constants";
import { useState } from "react";
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from "lucide-react";
import { moveLine } from "@/engine/line-order";
import { GROUP_LABEL_MAX, groupLines, hasGroups } from "@/engine/line-groups";
import {
  IngredientAutocomplete,
  type IngredientSelection,
} from "./ingredient-autocomplete";
import { NumberInput } from "@/components/shared/number-input";

interface IngredientLinesTableProps {
  lines: IngredientLine[];
  onChange: (lines: IngredientLine[]) => void;
  readOnly?: boolean;
}

export function IngredientLinesTable({
  lines,
  onChange,
  readOnly = false,
}: IngredientLinesTableProps) {
  const canSee = useCanSeeCosts();
  const getProduct = useProductStore((s) => s.getById);
  const getSubRecipe = useSubRecipeStore((s) => s.getById);
  // The row being dragged, and the row it would land on; both by index.
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  const showGroups = hasGroups(lines);
  const columns = readOnly ? 8 : 9;

  function move(from: number, to: number) {
    onChange(moveLine(lines, from, to));
  }

  function getIngredientName(line: IngredientLine): string {
    if (line.productId) {
      const product = getProduct(line.productId);
      return product?.name ?? "Unknown Product";
    }
    if (line.subRecipeId) {
      const subRecipe = getSubRecipe(line.subRecipeId);
      return subRecipe?.name ?? "Unknown Sub Recipe";
    }
    return "—";
  }

  function updateLine(index: number, changes: Partial<IngredientLine>) {
    const updated = lines.map((line, i) => {
      if (i !== index) return line;

      const merged = { ...line, ...changes };
      const nettQty = merged.nettQty;
      const refPercent = merged.refPercent;
      const costPerUnit = parseFloat(merged.costPerUnit);

      const { grossQty, lineCost } = calculateLineCost(
        nettQty,
        refPercent,
        costPerUnit,
      );

      return {
        ...merged,
        grossQty: grossQty.toNumber(),
        grossUnit: merged.nettUnit,
        lineCost: lineCost.toFixed(2),
      };
    });
    onChange(updated);
  }

  function removeLine(index: number) {
    const updated = lines
      .filter((_, i) => i !== index)
      .map((line, i) => ({ ...line, lineNumber: i + 1 }));
    onChange(updated);
  }

  function addIngredient(item: IngredientSelection) {
    const lineNumber = lines.length + 1;
    const { grossQty, lineCost } = calculateLineCost(
      0,
      item.refPercent,
      item.costPerUnit,
    );

    const newLine: IngredientLine = {
      id: crypto.randomUUID(),
      lineNumber,
      productId: item.type === "product" ? item.id : null,
      subRecipeId: item.type === "sub-recipe" ? item.id : null,
      nettQty: 0,
      nettUnit: item.unit,
      refPercent: item.refPercent,
      grossQty: grossQty.toNumber(),
      grossUnit: item.unit,
      costPerUnit: item.costPerUnit.toFixed(5),
      lineCost: lineCost.toFixed(2),
      // A new line joins the group the last one is in: ingredients are added
      // group by group (the dressing, then the garnish), and retyping the
      // label on every line was what made groups feel broken.
      groupLabel: lines.length > 0 ? lines[lines.length - 1].groupLabel ?? null : null,
    };

    onChange([...lines, newLine]);
  }

  if (lines.length === 0 && readOnly) {
    return (
      <div className="flex min-h-[120px] items-center justify-center rounded-lg border border-dashed">
        <p className="text-sm text-muted-foreground">No ingredients added</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-10">#</TableHead>
            <TableHead className="min-w-[180px]">Ingredient</TableHead>
            <TableHead className="w-24">Nett Qty</TableHead>
            <TableHead className="w-16">Unit</TableHead>
            {/* Called Ref% in the COGS workbook this came from. It is the
                share of the bought weight lost in prep, and Gross = Nett ÷
                (1 − Trim %): 220 g nett at 20 % is 275 g to buy. */}
            <TableHead className="w-20">
              <span title="Trim %: the share of the bought weight lost in prep (peel, bone, trim). Gross = Nett ÷ (1 − Trim %), so 220 g nett at 20 % is 275 g to buy. Called Ref% in the old workbook.">
                Trim %
              </span>
            </TableHead>
            <TableHead className="w-24">Gross Qty</TableHead>
            <TableHead className="w-24">Cost/Unit</TableHead>
            <TableHead className="w-24 text-right">Cost</TableHead>
            {!readOnly && <TableHead className="w-24"><span className="sr-only">Order and remove</span></TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {lines.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={readOnly ? 8 : 9}
                className="h-24 text-center text-muted-foreground"
              >
                No ingredients added. Click "Add ingredient" below to start.
              </TableCell>
            </TableRow>
          ) : (
            // One flat list of rows, each keyed by its own line. Wrapping each
            // group in a keyed fragment meant typing into a group box changed
            // which group a row sat in, React rebuilt the row, and the box
            // lost focus after one letter ("D" of "Dressing", yves 20 Dec).
            groupLines(lines).flatMap((group) => [
              showGroups ? (
                <TableRow key={`h-${group.lines[0].id}`} className="bg-muted/40 hover:bg-muted/40" data-testid="line-group-heading">
                  <TableCell colSpan={columns} className="py-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {group.label ?? "No group"}
                  </TableCell>
                </TableRow>
              ) : null,
              ...group.lines.map((line, j) => { const index = group.start + j; return (
              <TableRow
                key={line.id}
                data-testid="ingredient-line"
                className={dragOver === index && dragFrom !== index ? "border-t-2 border-t-primary" : undefined}
                onDragOver={readOnly || dragFrom === null ? undefined : (e) => {
                  e.preventDefault();
                  setDragOver(index);
                }}
                onDrop={readOnly || dragFrom === null ? undefined : (e) => {
                  e.preventDefault();
                  move(dragFrom, index);
                  setDragFrom(null);
                  setDragOver(null);
                }}
              >
                <TableCell className="text-muted-foreground">
                  {readOnly ? line.lineNumber : (
                    <span className="flex items-center gap-1">
                      {/* Dragging is the quick way; the arrow buttons beside the
                          bin are the same move for a keyboard or a screen reader. */}
                      <span
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(index));
                          setDragFrom(index);
                        }}
                        onDragEnd={() => { setDragFrom(null); setDragOver(null); }}
                        className="cursor-grab active:cursor-grabbing"
                        aria-hidden="true"
                        title="Drag to reorder"
                      >
                        <GripVertical className="size-3.5" />
                      </span>
                      {line.lineNumber}
                    </span>
                  )}
                </TableCell>
                <TableCell className="min-w-48 font-medium">
                  {/* The group box sits under the name, in its own row of the
                      cell. Inline beside the name it ran across the Nett Qty
                      box (yves's fix list, 20 Dec). */}
                  <div>
                    {getIngredientName(line)}
                    {line.subRecipeId && (
                      <span className="ml-1.5 text-xs text-muted-foreground">
                        (sub)
                      </span>
                    )}
                  </div>
                  {!readOnly && (
                    <Input
                      value={line.groupLabel ?? ""}
                      maxLength={GROUP_LABEL_MAX}
                      placeholder="Group, e.g. Sauce"
                      aria-label={`Group for ${getIngredientName(line)}`}
                      className="mt-1 block h-7 w-full max-w-48 text-xs font-normal"
                      onChange={(e) => onChange(lines.map((l, i) => (i === index ? { ...l, groupLabel: e.target.value } : l)))}
                    />
                  )}
                </TableCell>
                <TableCell>
                  {readOnly ? (
                    formatNumber(line.nettQty)
                  ) : (
                    <NumberInput
                      min={0}
                      value={line.nettQty} blankWhenZero
                      onValueChange={(n) =>
                        updateLine(index, {
                          nettQty: n,
                        })
                      }
                      aria-label={`Nett quantity for ${getIngredientName(line)}`}
                      className="h-7 w-20 tabular-nums"
                    />
                  )}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {line.nettUnit}
                </TableCell>
                <TableCell>
                  {readOnly ? (
                    `${line.refPercent}%`
                  ) : (
                    <NumberInput
                      min={0}
                      max={99}
                      value={line.refPercent} blankWhenZero
                      onValueChange={(n) =>
                        updateLine(index, {
                          refPercent: n,
                        })
                      }
                      aria-label={`Trim percent for ${getIngredientName(line)}`}
                      className="h-7 w-16 tabular-nums"
                    />
                  )}
                </TableCell>
                <TableCell className="tabular-nums">
                  {formatNumber(line.grossQty)}
                </TableCell>
                <TableCell className="tabular-nums text-muted-foreground">
                  {/*
                    Four places, not two: a per-unit cost is often a fraction of
                    a rupiah per gram, and at two it renders as 0,00 for half the
                    catalogue. Formatted rather than raw toFixed, so it uses the
                    same decimal separator as every other number on the page —
                    "120000.0000" beside "Rp 10.800,00" reads as unfinished.
                  */}
                  {canSee ? formatNumber(line.costPerUnit, 4) : <HiddenCost />}
                </TableCell>
                <TableCell className="text-right tabular-nums font-medium">
                  {canSee
                    ? formatCurrency(parseFloat(line.lineCost), undefined, COST_DECIMALS)
                    : <HiddenCost />}
                </TableCell>
                {!readOnly && (
                  <TableCell className="whitespace-nowrap">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === 0}
                      onClick={() => move(index, index - 1)}
                      aria-label={`Move ${getIngredientName(line)} up`}
                    >
                      <ArrowUp aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={index === lines.length - 1}
                      onClick={() => move(index, index + 1)}
                      aria-label={`Move ${getIngredientName(line)} down`}
                    >
                      <ArrowDown aria-hidden="true" className="size-3.5 text-muted-foreground" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => removeLine(index)}
                      aria-label={`Remove ${getIngredientName(line)}`}
                    >
                      <Trash2 aria-hidden="true" className="size-3.5 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </TableCell>
                )}
              </TableRow>
              ); }),
              showGroups ? (
                <TableRow key={`s-${group.lines[0].id}`} className="hover:bg-transparent" data-testid="line-group-subtotal">
                  <TableCell colSpan={7} className="py-1 text-right text-xs text-muted-foreground">
                    {group.label ?? "No group"} subtotal
                  </TableCell>
                  <TableCell className="py-1 text-right text-xs tabular-nums font-medium">
                    {canSee ? formatCurrency(group.subtotal, undefined, COST_DECIMALS) : <HiddenCost />}
                  </TableCell>
                  {!readOnly && <TableCell />}
                </TableRow>
              ) : null,
            ])
          )}
        </TableBody>
      </Table>

      {!readOnly && <IngredientAutocomplete onSelect={addIngredient} />}
    </div>
  );
}
