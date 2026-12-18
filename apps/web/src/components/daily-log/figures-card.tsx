// ---------------------------------------------------------------------------
// The day's figures on the log (LOG-004)
// ---------------------------------------------------------------------------
// Each figure says where it came from and when it was taken, because a log is
// read weeks later and "97 covers" means nothing without "from the takings,
// at 23:10". Sales appear only for readers the database sends them to (0199):
// nothing here decides that, and a reader without Revenue simply has no row.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { symbolWords } from "@/engine/adapters/weather";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  correctDailyLogCovers, fetchDailyLogPulls, pullDailyLogFigures, pullDailyLogWeather, recordDailyLogWeather,
} from "@/data/daily-log";
import { coversLine, latestByKind, type Pull } from "@/engine/daily-log";
import { formatCurrency } from "@/lib/format";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function stamp(p: Pull): string {
  const source = p.source === "daily_takings" ? "from the takings" : p.source === "manual" ? "typed in" : `from ${p.source}`;
  return `${source}, ${new Date(p.takenAt).toLocaleString()}${p.takenByEmail ? ` by ${p.takenByEmail}` : ""}`;
}

export function FiguresCard({ logId, editable }: { logId: string; editable: boolean }) {
  const [pulls, setPulls] = useState<Pull[] | null>(null);
  const [correcting, setCorrecting] = useState(false);
  const [covers, setCovers] = useState("");
  const [reason, setReason] = useState("");
  const [weather, setWeather] = useState({ conditions: "", high: "", low: "" });

  const load = useCallback(async () => {
    try { setPulls(await fetchDailyLogPulls(logId)); } catch { setPulls([]); }
  }, [logId]);
  useEffect(() => { void load(); }, [load]);

  const latest = latestByKind(pulls ?? []);
  const sales = latest.SALES;
  const w = latest.WEATHER;

  async function act(what: string, fn: () => Promise<unknown>): Promise<boolean> {
    try { await fn(); await load(); return true; } catch (err) { toast.error(what, { description: errorText(err) }); return false; }
  }
  const num = (s: string) => (s.trim() === "" ? null : Number(s));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <CardTitle className="text-base">The day's figures</CardTitle>
        {editable && (
          <Button size="sm" variant="outline" onClick={() => void act("The figures could not be pulled", () => pullDailyLogFigures(logId))}>
            <RefreshCw className="mr-1 size-4" aria-hidden="true" />Pull from takings
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div data-testid="figure-covers">
          <div><span className="text-muted-foreground">Covers: </span>{coversLine(latest.COVERS)}</div>
          {latest.COVERS && <div className="text-xs text-muted-foreground">{stamp(latest.COVERS)}</div>}
          {editable && latest.COVERS && !correcting && (
            <Button size="sm" variant="ghost" className="px-0" onClick={() => setCorrecting(true)}>Correct covers</Button>
          )}
          {editable && correcting && (
            <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              void act("The correction was not saved", () => correctDailyLogCovers(logId, latest.COVERS, Number(covers), reason))
                .then((ok) => { if (ok) { setCorrecting(false); setCovers(""); setReason(""); } });
            }}>
              <Input aria-label="Covers you stand behind" type="number" min={0} className="h-9 w-28" value={covers} onChange={(e) => setCovers(e.target.value)} />
              <Input aria-label="Why it differs" placeholder="Why it differs from the takings" className="h-9 w-72" value={reason} onChange={(e) => setReason(e.target.value)} />
              <Button type="submit" size="sm" disabled={covers === "" || !reason.trim()}>Save correction</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setCorrecting(false)}>Cancel</Button>
            </form>
          )}
        </div>

        {sales && (
          <div data-testid="figure-sales">
            <div>
              <span className="text-muted-foreground">Sales: </span>
              {sales.payload.gross == null ? "Unknown: no takings were recorded"
                : `${formatCurrency(String(sales.payload.gross))} gross, ${formatCurrency(String(sales.payload.net))} net`}
            </div>
            <div className="text-xs text-muted-foreground">{stamp(sales)}</div>
          </div>
        )}

        <div data-testid="figure-weather">
          <div>
            <span className="text-muted-foreground">Weather: </span>
            {w ? [w.payload.forecast === true ? symbolWords(String(w.payload.conditions ?? "")) : w.payload.conditions, w.payload.high_c != null ? `high ${String(w.payload.high_c)} °C` : null,
                  w.payload.low_c != null ? `low ${String(w.payload.low_c)} °C` : null].filter(Boolean).join(", ")
               : "Not recorded"}
          </div>
          {w && <div className="text-xs text-muted-foreground">{stamp(w)}</div>}
          {w?.payload.forecast === true && (
            <div className="text-xs text-muted-foreground" data-testid="weather-credit">
              A forecast, not a measurement. {String(w.payload.attribution ?? "")}
            </div>
          )}
          {editable && (
            <form className="mt-2 flex flex-wrap items-end gap-2" onSubmit={(e) => {
              e.preventDefault();
              void act("The weather was not saved", () => recordDailyLogWeather(logId, {
                conditions: weather.conditions, highC: num(weather.high), lowC: num(weather.low),
              })).then((ok) => { if (ok) setWeather({ conditions: "", high: "", low: "" }); });
            }}>
              <Input aria-label="Conditions" placeholder="Sunny, heavy rain…" className="h-9 w-44" value={weather.conditions}
                onChange={(e) => setWeather({ ...weather, conditions: e.target.value })} />
              <Input aria-label="High °C" type="number" className="h-9 w-24" value={weather.high} onChange={(e) => setWeather({ ...weather, high: e.target.value })} />
              <Input aria-label="Low °C" type="number" className="h-9 w-24" value={weather.low} onChange={(e) => setWeather({ ...weather, low: e.target.value })} />
              <Button type="submit" size="sm" variant="outline" disabled={!weather.conditions.trim()}>Record weather</Button>
            </form>
          )}
          {editable && !(pulls ?? []).some((p) => p.kind === "WEATHER" && p.source === "manual") && (
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => void act("The forecast could not be pulled", async () => {
              if (!(await pullDailyLogWeather(logId))) {
                throw new Error("No weather feed has a forecast for this day. Add one under Administration → Connections, or type it in.");
              }
            })}>
              Use the forecast
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
