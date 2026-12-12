// ---------------------------------------------------------------------------
// Which reference intakes the venue's nutrition is read against (NUT-002)
// ---------------------------------------------------------------------------
// The percentages on every nutrition panel are of a reference intake, and
// which one is law: 1169/2011 Annex XIII in the EU and the UK, 21 CFR 101.9
// in the United States. EU/UK unless the venue says otherwise. Owners and
// administrators set it; the database refuses anybody else (0179).
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Apple } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { saveVenueNutritionReference } from "@/data/repository";
import { REFERENCE_SETS } from "@/engine/nutrition-reference";
import { useVenueStore } from "@/stores/venue-store";

export function VenueNutritionCard({ canManage }: { canManage: boolean }) {
  const current = useVenueStore((s) => s.settings.nutritionReference);
  const [code, setCode] = useState(current);
  const [busy, setBusy] = useState(false);
  const changed = code !== current;
  const chosen = REFERENCE_SETS.find((r) => r.code === code);

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Apple className="size-4" />Nutrition reference values
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          What the percentages on every nutrition panel are a share of. Use the
          values of the country whose rules your menus and labels follow.
        </p>
        <div className="max-w-sm space-y-2">
          <Label htmlFor="venue-nutrition-reference">Reference values</Label>
          <select id="venue-nutrition-reference" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm"
            value={code} disabled={!canManage || busy}
            onChange={(e) => setCode(e.target.value)}>
            {REFERENCE_SETS.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
          </select>
        </div>
        {chosen?.footnote && <p className="text-xs text-muted-foreground">{chosen.footnote}</p>}
        {canManage ? (
          <Button size="sm" disabled={!changed || busy} onClick={async () => {
            setBusy(true);
            try {
              await saveVenueNutritionReference(code);
              await useVenueStore.getState().load();
              toast.success(`Nutrition now read against ${chosen?.name ?? code}`);
            } catch (err) {
              toast.error("Could not change the reference values", {
                description: err instanceof Error ? err.message : String(err),
              });
            } finally { setBusy(false); }
          }}>Save reference values</Button>
        ) : (
          <p className="text-xs text-muted-foreground">
            An owner or administrator can change this.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
