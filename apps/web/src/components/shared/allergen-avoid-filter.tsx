// ---------------------------------------------------------------------------
// "Avoid" filter: the guest's allergies in, the dishes that declare none out
// ---------------------------------------------------------------------------
// Worded as avoiding, not as "free from", because that is all a filter over
// declarations can say. The rules are in engine/allergen-filter.ts.
// ---------------------------------------------------------------------------

import { Popover, PopoverTrigger, PopoverContent } from "@/components/ui/popover";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { ALLERGEN_SUBSTANCES } from "@/lib/allergens";
import type { AllergenFilter } from "@/engine/allergen-filter";

export function AllergenAvoidFilter({
  value,
  onChange,
}: {
  value: AllergenFilter;
  onChange: (next: AllergenFilter) => void;
}) {
  const count = value.avoid.length;
  const toggle = (id: string) =>
    onChange({
      ...value,
      avoid: value.avoid.includes(id) ? value.avoid.filter((a) => a !== id) : [...value.avoid, id],
    });

  return (
    <Popover>
      <PopoverTrigger className={cn(buttonVariants({ variant: count ? "default" : "outline", size: "sm" }))}>
        {count ? `Avoiding ${count} allergen${count === 1 ? "" : "s"}` : "Avoid allergens"}
      </PopoverTrigger>
      <PopoverContent className="w-72" align="start">
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Hide dishes that declare</legend>
          <div className="grid grid-cols-1 gap-1">
            {ALLERGEN_SUBSTANCES.map((a) => (
              <label key={a.id} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4"
                  checked={value.avoid.includes(a.id)}
                  onChange={() => toggle(a.id)}
                />
                {a.name}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="mt-3 flex items-start gap-2 border-t border-border pt-3 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4"
            checked={value.showMayContain}
            onChange={(e) => onChange({ ...value, showMayContain: e.target.checked })}
          />
          <span>
            Also show dishes that only <em>may contain</em> them (marked)
          </span>
        </label>
        {count > 0 && (
          <button
            type="button"
            className="mt-3 text-sm underline underline-offset-2"
            onClick={() => onChange({ avoid: [], showMayContain: false })}
          >
            Clear
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
