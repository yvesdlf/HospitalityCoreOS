// ---------------------------------------------------------------------------
// "Fields shown": the optional columns of the catalogue lists (0183)
// ---------------------------------------------------------------------------
// Display only, and the card says so: hiding a column changes what a list
// shows, not what is stored or who may see it. Allergens can be hidden from
// the dishes list and nowhere else (engine/fields-shown.ts says why).
// ---------------------------------------------------------------------------

import { useState } from "react";
import { Columns3 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { saveVenueHiddenListFields } from "@/data/repository";
import { OPTIONAL_FIELDS, normaliseHidden } from "@/engine/fields-shown";
import { useVenueStore } from "@/stores/venue-store";

const LISTS = [
  { list: "products", title: "Products list" },
  { list: "preparations", title: "Preparations list" },
  { list: "dishes", title: "Dishes list" },
] as const;

export function FieldsShownCard({ canManage }: { canManage: boolean }) {
  const saved = useVenueStore((s) => s.settings.hiddenListFields);
  const [hidden, setHidden] = useState<string[]>(normaliseHidden(saved));
  const [busy, setBusy] = useState(false);
  const changed = hidden.join() !== normaliseHidden(saved).join();

  return (
    <Card data-testid="fields-shown">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <Columns3 className="size-4" />Fields shown
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          Untick the columns your venue does not use. This only changes what the lists show: the
          information is still kept, imported, exported and shown on each record, and it is not a way
          of restricting who sees what.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          {LISTS.map(({ list, title }) => (
            <fieldset key={list} className="space-y-2">
              <legend className="text-sm font-medium">{title}</legend>
              {OPTIONAL_FIELDS.filter((f) => f.list === list).map((f) => (
                <label key={f.key} className="flex items-start gap-2 text-sm">
                  <input type="checkbox" className="mt-1" disabled={!canManage || busy}
                    checked={!hidden.includes(f.key)}
                    onChange={(e) => setHidden((h) => normaliseHidden(
                      e.target.checked ? h.filter((k) => k !== f.key) : [...h, f.key]))} />
                  <span>
                    {f.label}
                    {f.note && <span className="block text-xs text-muted-foreground">{f.note}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        {canManage ? (
          <Button size="sm" disabled={!changed || busy} onClick={async () => {
            setBusy(true);
            try {
              await saveVenueHiddenListFields(hidden);
              await useVenueStore.getState().load();
              toast.success("Lists updated");
            } catch (err) {
              toast.error("Could not save", { description: err instanceof Error ? err.message : String(err) });
            } finally { setBusy(false); }
          }}>Save fields shown</Button>
        ) : (
          <p className="text-xs text-muted-foreground">An owner or administrator can change this.</p>
        )}
      </CardContent>
    </Card>
  );
}
