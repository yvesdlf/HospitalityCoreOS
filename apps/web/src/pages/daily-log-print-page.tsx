// ---------------------------------------------------------------------------
// The day's log as a sheet, for paper or PDF (LOG-007)
// ---------------------------------------------------------------------------
// "PDF built for the sharer's permissions": the sheet is drawn from the same
// queries as the screen, under the reader's own row security, so a manager
// without Revenue prints a log with no sales on it because the database
// never sent them, not because this page hid them. The browser's print
// dialog makes the PDF; nothing is rendered on a server that could see more.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, Printer } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  fetchDailyLog, fetchDailyLogAddenda, fetchDailyLogPulls, type DailyLogAddendum, type DailyLogDay,
} from "@/data/daily-log";
import { fetchKnownEventsBetween, type KnownEvent } from "@/data/forecast";
import { fetchEmployees } from "@/data/people";
import { coversLine, eventEffect, latestByKind, type Pull } from "@/engine/daily-log";
import { formatCurrency } from "@/lib/format";
import { addDays, useNow, venueToday } from "@/lib/today";

export function DailyLogPrintPage() {
  const [params] = useSearchParams();
  const asked = params.get("date") ?? "";
  const onDate = /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : venueToday();
  const printedOn = useNow();
  const [state, setState] = useState<{ day: DailyLogDay | null; pulls: Pull[]; addenda: DailyLogAddendum[]; events: KnownEvent[] } | null>(null);
  // Names for people chosen from the staff list. Former staff included: the
  // person in charge that night may have left since, and the sheet is a record.
  const [names, setNames] = useState<Map<string, string>>(new Map());
  useEffect(() => {
    fetchEmployees().then((e) => setNames(new Map(e.map((x) => [x.id, `${x.firstName} ${x.lastName}`.trim()])))).catch(() => setNames(new Map()));
  }, []);

  useEffect(() => {
    let live = true;
    void (async () => {
      const day = await fetchDailyLog(onDate);
      const [pulls, addenda, events] = day
        ? await Promise.all([fetchDailyLogPulls(day.log.id), fetchDailyLogAddenda(day.log.id), fetchKnownEventsBetween(onDate, addDays(onDate, 7))])
        : [[], [], []];
      if (live) setState({ day, pulls, addenda, events });
    })();
    return () => { live = false; };
  }, [onDate]);

  if (!state) return <p className="p-6 text-sm text-muted-foreground">Loading…</p>;
  const { day, pulls, addenda, events } = state;
  const latest = latestByKind(pulls);
  const w = latest.WEATHER;

  return (
    <div className="mx-auto max-w-3xl p-6">
      <div className="mb-4 flex items-center justify-between print:hidden">
        <Button variant="ghost" size="sm" render={<Link to={`/daily-log?date=${onDate}`} />}>
          <ArrowLeft className="mr-1 size-4" aria-hidden="true" />Back to the log
        </Button>
        <Button size="sm" onClick={() => window.print()} disabled={!day}>
          <Printer className="mr-1 size-4" aria-hidden="true" />Print or save as PDF
        </Button>
      </div>

      {!day ? <p className="text-sm text-muted-foreground">No log was started for this day.</p> : (
        <article className="space-y-4 text-sm" aria-label="Daily log sheet">
          <header>
            <h1 className="text-xl font-semibold">
              Daily log, {new Date(`${onDate}T12:00:00`).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
            </h1>
            <p className="text-muted-foreground">
              {day.log.status === "SUBMITTED"
                ? `Submitted by ${day.log.submittedByEmail} at ${new Date(day.log.submittedAt!).toLocaleString()}`
                : "Draft: not yet submitted, and may still change"}
              {` · printed ${printedOn.toLocaleString()}`}
            </p>
          </header>

          <section>
            <h2 className="font-medium">In charge</h2>
            {day.periods.length === 0 ? <p>Not recorded.</p> : (
              <ul>{day.periods.map((p) => <li key={p.id}>{p.service}: {p.personInChargeEmployeeId ? (names.get(p.personInChargeEmployeeId) ?? "a member of staff") : p.personInChargeName}</li>)}</ul>
            )}
          </section>

          <section data-testid="sheet-figures">
            <h2 className="font-medium">The day's figures</h2>
            <p>Covers: {coversLine(latest.COVERS)}</p>
            {latest.SALES && (
              <p>Sales: {latest.SALES.payload.gross == null ? "unknown"
                : `${formatCurrency(String(latest.SALES.payload.gross))} gross, ${formatCurrency(String(latest.SALES.payload.net))} net`}</p>
            )}
            <p>Weather: {w ? [w.payload.conditions, w.payload.high_c != null ? `high ${String(w.payload.high_c)} °C` : null,
              w.payload.low_c != null ? `low ${String(w.payload.low_c)} °C` : null].filter(Boolean).join(", ") : "not recorded"}</p>
          </section>

          {day.log.summary?.trim() && (
            <section><h2 className="font-medium">Summary</h2><p className="whitespace-pre-wrap">{day.log.summary}</p></section>
          )}

          <section>
            <h2 className="font-medium">Notes</h2>
            {day.notes.length === 0 ? <p>None.</p> : (
              <ul className="list-disc pl-5">{day.notes.map((n) => <li key={n.id} className="whitespace-pre-wrap">{n.body}</li>)}</ul>
            )}
          </section>

          {events.length > 0 && (
            <section>
              <h2 className="font-medium">Events, this day and the week ahead</h2>
              <ul>{events.map((e) => <li key={e.id}>{e.onDate}: {e.name} ({eventEffect(e)})</li>)}</ul>
            </section>
          )}

          {addenda.length > 0 && (
            <section>
              <h2 className="font-medium">Added after submitting</h2>
              <ul>{addenda.map((a) => <li key={a.id}>{a.body} ({a.writtenByEmail}, {new Date(a.createdAt).toLocaleString()})</li>)}</ul>
            </section>
          )}
        </article>
      )}
    </div>
  );
}
