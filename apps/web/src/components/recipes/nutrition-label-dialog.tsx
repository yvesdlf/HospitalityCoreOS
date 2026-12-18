// ---------------------------------------------------------------------------
// Make a nutrition label from a dish (NUT-003)
// ---------------------------------------------------------------------------
// The figures come from the dish's ingredients, the format's rules from
// engine/nutrition-label.ts. Three things a person has to supply, because the
// system does not hold them and guessing would be a confident wrong label:
//
//   - the weight of a portion as served (cooking loses water);
//   - saturates and sugars, which ingredients do not yet record here, from a
//     specification or an analysis;
//   - the decision to print, which is refused while anything mandatory is
//     missing or the ingredient data is incomplete.
//
// Nothing here is saved: a label is printed from what is on screen, and the
// figures it was made from are the dish's, which are.
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { escapeHtml, printHtml } from "@/lib/print";
import { Printer, Tag, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label as FieldLabel } from "@/components/ui/label";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { buildLabel, type Label, type LabelFormat } from "@/engine/nutrition-label";
import { saltGrams } from "@/engine/nutrition-reference";
import { evaluateClaims, NOT_CHECKED, type ClaimResult } from "@/engine/nutrition-claims";
import type { NutritionPer100g } from "@/engine/nutrition-engine";

const FORMATS: { code: LabelFormat; name: string }[] = [
  { code: "EU_1169", name: "EU and UK (Regulation 1169/2011)" },
  { code: "UAE_GSO_2233", name: "UAE (UAE.S GSO 2233:2019)" },
];

function num(s: string): number | null {
  const t = s.trim();
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function NutritionLabelButton({
  perPortion,
  gramsFromIngredients,
  incomplete,
  defaultFormat,
}: {
  perPortion: NutritionPer100g;
  /** A portion's weight from its raw ingredients, or null when not every line has one. */
  gramsFromIngredients: number | null;
  /** Some ingredients carry no nutrition data, so the totals are a minimum. */
  incomplete: boolean;
  defaultFormat: LabelFormat;
}) {
  const [open, setOpen] = useState(false);
  const [format, setFormat] = useState<LabelFormat>(defaultFormat);
  const [served, setServed] = useState("");
  const [saturates, setSaturates] = useState("");
  const [sugars, setSugars] = useState("");
  const [trans, setTrans] = useState("");
  const [fibre, setFibre] = useState("");
  const [liquid, setLiquid] = useState(false);

  const weighed = num(served);
  const grams = weighed ?? gramsFromIngredients;
  const label: Label | null = useMemo(() => {
    if (!grams || !(grams > 0)) return null;
    return buildLabel(
      format,
      {
        fatG: perPortion.fatG, carbsG: perPortion.carbsG, proteinG: perPortion.proteinG,
        saltG: saltGrams(perPortion.sodiumMg),
        saturatesG: num(saturates), sugarsG: num(sugars),
      },
      grams,
      { weightFromIngredients: weighed === null },
    );
  }, [format, perPortion, grams, weighed, saturates, sugars]);

  // NUT-004: what this dish may say about itself on a menu, per 100 g as
  // served. Same inputs as the label, so the two cannot disagree.
  const claims: ClaimResult[] | null = useMemo(() => {
    if (!grams || !(grams > 0)) return null;
    const k = 100 / grams;
    const per = (v: number | null) => (v === null ? null : v * k);
    return evaluateClaims(
      {
        fatG: perPortion.fatG * k, carbsG: perPortion.carbsG * k, proteinG: perPortion.proteinG * k,
        saltG: saltGrams(perPortion.sodiumMg) * k,
        saturatesG: per(num(saturates)), sugarsG: per(num(sugars)),
        transG: per(num(trans)), fibreG: per(num(fibre)),
        liquid,
      },
      { incomplete, weightEstimated: weighed === null },
    );
  }, [perPortion, grams, weighed, saturates, sugars, trans, fibre, liquid, incomplete]);

  const blockers = [
    ...(incomplete ? ["some ingredients carry no nutrition data, so every figure is a minimum"] : []),
    ...(label?.missing.length ? [`${label.missing.join(" and ")} ${label.missing.length === 1 ? "is" : "are"} not recorded`] : []),
    ...(weighed === null ? ["the portion has not been weighed as served"] : []),
    ...(!grams ? ["a portion has no weight to work per 100 g from"] : []),
  ];

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
        <Tag aria-hidden="true" />
        Make a label
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nutrition label</DialogTitle>
            <DialogDescription>
              Worked out from this dish's ingredients and rounded by the rules of the format you choose.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-format">Format</FieldLabel>
              <select id="nl-format" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
                value={format} onChange={(e) => setFormat(e.target.value as LabelFormat)}>
                {FORMATS.map((f) => <option key={f.code} value={f.code}>{f.name}</option>)}
              </select>
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-served">A portion as served, in grams</FieldLabel>
              <Input id="nl-served" inputMode="decimal" value={served} onChange={(e) => setServed(e.target.value)}
                placeholder={gramsFromIngredients ? `${Math.round(gramsFromIngredients)} raw` : "weigh one"} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-sat">Saturates per portion, g (from a specification)</FieldLabel>
              <Input id="nl-sat" inputMode="decimal" value={saturates} onChange={(e) => setSaturates(e.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-sug">Sugars per portion, g (from a specification)</FieldLabel>
              <Input id="nl-sug" inputMode="decimal" value={sugars} onChange={(e) => setSugars(e.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-trans">Trans fat per portion, g (for saturated-fat claims)</FieldLabel>
              <Input id="nl-trans" inputMode="decimal" value={trans} onChange={(e) => setTrans(e.target.value)} />
            </div>
            <div className="space-y-1">
              <FieldLabel htmlFor="nl-fibre">Fibre per portion, g (for fibre claims)</FieldLabel>
              <Input id="nl-fibre" inputMode="decimal" value={fibre} onChange={(e) => setFibre(e.target.value)} />
            </div>
            <label className="flex items-center gap-2 text-sm sm:col-span-2">
              <input type="checkbox" checked={liquid} onChange={(e) => setLiquid(e.target.checked)} />
              This is a drink (claims are then per 100 ml, with lower limits)
            </label>
          </div>

          {label && <LabelTable label={label} grams={grams!} />}

          {claims && <ClaimsTable claims={claims} />}

          {blockers.length > 0 ? (
            <p role="alert" data-testid="label-not-ready" className="flex items-start gap-2 rounded-lg border border-status-warning bg-status-warning-soft p-3 text-sm">
              <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>Not ready to print: {blockers.join("; ")}.</span>
            </p>
          ) : (
            <div className="flex justify-end">
              <Button onClick={() => label && printLabel(label, grams!)}>
                <Printer aria-hidden="true" />
                Print label
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function LabelTable({ label, grams }: { label: Label; grams: number }) {
  return (
    <table className="w-full border text-sm" data-testid="nutrition-label">
      <caption className="border-b p-2 text-left font-semibold">{label.title}</caption>
      <thead>
        <tr className="border-b text-left">
          <th className="p-2" />
          <th className="p-2 text-right">Per 100 g</th>
          <th className="p-2 text-right">Per portion ({Math.round(grams)} g)</th>
          <th className="p-2 text-right">{label.percentHeading}</th>
        </tr>
      </thead>
      <tbody>
        {label.rows.map((r) => (
          <tr key={r.key} className="border-b">
            <th scope="row" className={`p-2 text-left font-normal ${r.sub ? "pl-6" : ""}`}>
              {r.label}
              {r.arabic && <span dir="rtl" lang="ar" className="ml-2 text-muted-foreground">{r.arabic}</span>}
            </th>
            <td className="p-2 text-right tabular-nums">{r.per100g ?? <em>not recorded</em>}</td>
            <td className="p-2 text-right tabular-nums">{r.perPortion ?? <em>not recorded</em>}</td>
            <td className="p-2 text-right tabular-nums">{r.percent ?? ""}</td>
          </tr>
        ))}
      </tbody>
      <tfoot>
        <tr><td colSpan={4} className="p-2 text-xs text-muted-foreground">{label.footnote}</td></tr>
      </tfoot>
    </table>
  );
}

const escape = escapeHtml;

function printLabel(label: Label, grams: number) {
  const rows = label.rows.map((r) => `<tr><th style="text-align:left;font-weight:normal;padding-left:${r.sub ? "1.2em" : "0"}">${escape(r.label)}${r.arabic ? ` <span dir="rtl" lang="ar">${escape(r.arabic)}</span>` : ""}</th><td>${escape(r.per100g ?? "")}</td><td>${escape(r.perPortion ?? "")}</td><td>${escape(r.percent ?? "")}</td></tr>`).join("");
  printHtml(`<!doctype html><html><head><meta charset="utf-8"><title>${escape(label.title)}</title>
<style>body{font:12px/1.4 Arial,sans-serif;margin:12px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #000;padding:3px 4px}td{text-align:right}caption{font-weight:bold;text-align:left;padding-bottom:4px}</style></head>
<body><table><caption>${escape(label.title)}</caption><thead><tr><th></th><td><b>Per 100 g</b></td><td><b>Per portion (${Math.round(grams)} g)</b></td><td><b>${escape(label.percentHeading)}</b></td></tr></thead><tbody>${rows}</tbody></table><p style="font-size:10px">${escape(label.footnote)}</p></body></html>`, "width=480,height=640");
}

const VERDICT: Record<ClaimResult["verdict"], { text: string; tone: string }> = {
  MET: { text: "May claim", tone: "text-status-success" },
  NOT_MET: { text: "May not claim", tone: "text-status-danger" },
  UNKNOWN: { text: "Cannot tell", tone: "text-status-warning" },
};

function ClaimsTable({ claims }: { claims: ClaimResult[] }) {
  return (
    <details className="rounded-lg border p-2 text-sm" data-testid="nutrition-claims">
      <summary className="cursor-pointer font-medium">
        Claims this dish may make ({claims.filter((c) => c.verdict === "MET").length} of {claims.length}), Regulation 1924/2006
      </summary>
      <table className="mt-2 w-full">
        <tbody>
          {claims.map((c) => (
            <tr key={c.key} className="border-t align-top" data-claim={c.key}>
              <th scope="row" className="py-1 pr-2 text-left font-normal">{c.claim}</th>
              <td className={`py-1 pr-2 whitespace-nowrap font-medium ${VERDICT[c.verdict].tone}`}>{VERDICT[c.verdict].text}</td>
              <td className="py-1 text-muted-foreground">{c.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        Not checked, because the figures cannot show them: {NOT_CHECKED.join("; ").toLowerCase()}.
      </p>
    </details>
  );
}
