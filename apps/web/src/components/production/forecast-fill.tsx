// ---------------------------------------------------------------------------
// Fill the plan from the forecast (PRO-001)
// ---------------------------------------------------------------------------
// The day's forecast covers, split across dishes by the last eight weeks'
// menu mix (engine/menu-mix.ts). It fills the plan and nothing else: the chef
// still reads and edits every figure, and the pull list nets the shelf.
// ---------------------------------------------------------------------------

import { useState } from "react";
import { CalendarRange } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fetchForecasts, fetchMenuMix } from "@/data/forecast";
import { dishesFromForecast } from "@/engine/menu-mix";
import { addDays, venueToday } from "@/lib/today";

export function ForecastFill({ onFill }: { onFill: (dishes: Record<string, number>) => void }) {
  const [day, setDay] = useState(() => addDays(venueToday(), 1));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);

  async function fill() {
    setBusy(true);
    setSaid(null);
    try {
      const forecasts = (await fetchForecasts(day)).filter((f) => f.forecastFor === day);
      const covers = forecasts.reduce((n, f) => n + (f.covers ?? 0), 0);
      if (covers <= 0) {
        setSaid("There is no forecast for that day yet. Build one under Sales, or enter covers by hand.");
        return;
      }
      const { mix, historyCovers } = await fetchMenuMix(addDays(day, -56));
      const r = dishesFromForecast(covers, mix, historyCovers);
      const n = Object.keys(r.dishes).length;
      if (n === 0) {
        setSaid("No dishes have sold in the last eight weeks, so there is no menu mix to split the covers by.");
        return;
      }
      onFill(r.dishes);
      setSaid(
        `${covers} covers forecast, split across ${n} dishes by the last eight weeks' sales` +
          (r.assumedOnePerCover
            ? ". No guest counts were recorded for those weeks, so one dish a guest is assumed."
            : `, at ${r.dishesPerCover.toFixed(1)} dishes a guest.`),
      );
    } catch (err) {
      toast.error("Could not read the forecast", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-md border p-3" data-testid="forecast-fill">
      <Label htmlFor="ff-day" className="text-xs">From the forecast for</Label>
      <div className="flex gap-2">
        <Input id="ff-day" type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        <Button variant="outline" disabled={busy || !day} onClick={() => void fill()}>
          <CalendarRange className="size-4" aria-hidden="true" /> Fill
        </Button>
      </div>
      {said && <p className="text-xs text-muted-foreground" data-testid="forecast-fill-said">{said}</p>}
    </div>
  );
}
