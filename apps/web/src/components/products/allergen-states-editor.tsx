// ---------------------------------------------------------------------------
// ALG-001: each allergen is not declared, contains, may contain, or free from
// ---------------------------------------------------------------------------
// One row per allergen, with its written name (AGENTS.md §8: a code never
// replaces it). "Not declared" is the default and is not a claim; "Free from"
// is, so it is unavailable while the list still needs checking against the
// label, which is also what the database enforces (0171).
// ---------------------------------------------------------------------------

import { useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ALLERGEN_SUBSTANCES, resolveAllergen } from "@/lib/allergens";
import { addCustomAllergen, type CustomAllergen } from "@/data/custom-allergens";

export type AllergenState = "none" | "contains" | "may" | "free";

export interface AllergenStates {
  contains: string[];
  mayContain: string[];
  freeFrom: string[];
}

const STATES: { value: AllergenState; label: string }[] = [
  { value: "none", label: "Not declared" },
  { value: "contains", label: "Contains" },
  { value: "may", label: "May contain" },
  { value: "free", label: "Free from" },
];

/** A stored value onto the code it is kept under: registry id, or as typed. */
function codeOf(value: string): string {
  const r = resolveAllergen(value);
  return r.known ? r.definition.id : r.raw.trim().toUpperCase();
}

export function stateOf(code: string, s: AllergenStates): AllergenState {
  if (s.contains.some((v) => codeOf(v) === code)) return "contains";
  if (s.mayContain.some((v) => codeOf(v) === code)) return "may";
  if (s.freeFrom.some((v) => codeOf(v) === code)) return "free";
  return "none";
}

export function withState(code: string, state: AllergenState, s: AllergenStates): AllergenStates {
  const drop = (list: string[]) => list.filter((v) => codeOf(v) !== code);
  const next = { contains: drop(s.contains), mayContain: drop(s.mayContain), freeFrom: drop(s.freeFrom) };
  if (state === "contains") next.contains.push(code);
  if (state === "may") next.mayContain.push(code);
  if (state === "free") next.freeFrom.push(code);
  return next;
}

export function AllergenStatesEditor({
  value, onChange, custom, onCustomAdded, freeFromLocked, canAddCustom,
}: {
  value: AllergenStates;
  onChange: (next: AllergenStates) => void;
  custom: CustomAllergen[];
  onCustomAdded: (a: CustomAllergen) => void;
  freeFromLocked: boolean;
  canAddCustom: boolean;
}) {
  const [newName, setNewName] = useState("");
  const [adding, setAdding] = useState(false);

  const rows = useMemo(() => {
    const list = [
      ...ALLERGEN_SUBSTANCES.map((a) => ({ code: a.id, name: a.name, note: a.note ?? null })),
      ...custom.map((c) => ({ code: c.code, name: c.name, note: c.note })),
    ];
    // Anything already on the product that neither list knows, so it can be
    // seen and changed rather than silently kept.
    const known = new Set(list.map((r) => r.code));
    for (const v of [...value.contains, ...value.mayContain, ...value.freeFrom]) {
      const code = codeOf(v);
      if (!known.has(code)) { known.add(code); list.push({ code, name: v, note: "Not in your allergen list" }); }
    }
    return list;
  }, [custom, value]);

  const add = async () => {
    if (!newName.trim()) return;
    setAdding(true);
    try {
      const created = await addCustomAllergen(newName);
      onCustomAdded(created);
      setNewName("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not add the allergen");
    } finally {
      setAdding(false);
    }
  };

  return (
    <div className="space-y-2">
      {freeFromLocked && (
        <p className="text-xs text-muted-foreground">
          "Free from" is a claim, so it can be ticked once someone has read the label and
          cleared the check below.
        </p>
      )}
      <div role="group" aria-label="Allergen declarations" className="divide-y rounded-md border">
        {rows.map((r) => {
          const current = stateOf(r.code, value);
          return (
            <fieldset key={r.code} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-2">
              <legend className="sr-only">{r.name}</legend>
              <span className="min-w-48 flex-1 text-sm" title={r.note ?? undefined}>{r.name}</span>
              {STATES.map((s) => {
                const disabled = s.value === "free" && freeFromLocked && current !== "free";
                return (
                  <label key={s.value} className={`flex items-center gap-1.5 text-xs ${disabled ? "opacity-50" : ""}`}>
                    <input
                      type="radio"
                      name={`allergen-${r.code}`}
                      value={s.value}
                      checked={current === s.value}
                      disabled={disabled}
                      onChange={() => onChange(withState(r.code, s.value, value))}
                      aria-label={`${r.name}: ${s.label}`}
                    />
                    {s.label}
                  </label>
                );
              })}
            </fieldset>
          );
        })}
      </div>
      {canAddCustom && (
        <div className="flex gap-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Add an allergen your guests ask about, e.g. Kiwi fruit"
            aria-label="New allergen name"
          />
          <Button type="button" variant="outline" disabled={adding || !newName.trim()} onClick={add}>
            Add allergen
          </Button>
        </div>
      )}
    </div>
  );
}
