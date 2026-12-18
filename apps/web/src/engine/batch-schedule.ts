// ---------------------------------------------------------------------------
// PRO-003: on which day to make each batch, for the days ahead
// ---------------------------------------------------------------------------
// The prep list says what today needs. Across a week the question is
// different: a stock that keeps five days is made once for Monday to Friday,
// not five times, and a dressing that keeps one day is made every day it is
// used. So each preparation is scheduled against its shelf life.
//
// The rule, per preparation, day by day:
//   - use what is already made and still within its use-by, oldest first;
//   - if that is not enough, make a batch on that day, big enough (in whole
//     batches) for that day and every later day its use-by still covers.
//
// The use-by is the label's (0210): made on day D, use by D + shelf life,
// where the shelf life is the preparation's own or the venue's
// PREP_USE_BY_DAYS, or 3. The schedule and the label that goes on the tub
// cannot disagree about when it must be gone.
//
// Conflicts are warnings, never silent rescheduling. A chef decides whether
// to move a batch; the warning says where it could go:
//   - a day's prep minutes over what the kitchen has;
//   - a preparation with no prep time, so the day's total is a minimum;
//   - what will pass its use-by unused inside the days planned (waste);
//   - a preparation with no shelf life of its own, so the venue default is
//     assumed.
// ---------------------------------------------------------------------------

export interface DayNeed {
  date: string; // YYYY-MM-DD
  /** Quantity needed that day, in the preparation's own yield unit. */
  qty: number;
}

export interface PrepToSchedule {
  id: string;
  name: string;
  unit: string;
  batchYield: number;
  shelfLifeDays: number | null;
  /** Minutes one batch takes; null when nobody has timed it. */
  minutesPerBatch: number | null;
  needs: DayNeed[];
}

export interface ScheduledBatch {
  prepId: string;
  name: string;
  makeOn: string;
  batches: number;
  qty: number;
  unit: string;
  useBy: string;
  /** The days this batch is used on. */
  covers: string[];
  minutes: number | null;
  /** The earliest day it could be made and still cover all of `covers`. */
  earliest: string;
}

export interface ScheduleWarning {
  kind: "OVER_CAPACITY" | "UNTIMED" | "WASTE" | "DEFAULT_SHELF_LIFE";
  date?: string;
  prepId?: string;
  text: string;
}

export interface Schedule {
  days: { date: string; batches: ScheduledBatch[]; minutes: number; untimed: number }[];
  warnings: ScheduleWarning[];
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function hours(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  return m ? `${h} h ${m}` : `${h} h`;
}

// Rounding: a need of 2.0000001 batches from float arithmetic is 2 batches,
// not 3. A gram of slack on a batch is not worth a third pot of stock.
const EPS = 1e-6;

export function scheduleBatches(
  dates: string[],
  preps: PrepToSchedule[],
  opts: { defaultShelfLifeDays: number; minutesPerDay: number | null },
): Schedule {
  const warnings: ScheduleWarning[] = [];
  const byDay = new Map(dates.map((d) => [d, [] as ScheduledBatch[]]));
  const last = dates[dates.length - 1];

  for (const p of preps) {
    if (!(p.batchYield > 0)) continue;
    const life = p.shelfLifeDays ?? opts.defaultShelfLifeDays;
    if (p.shelfLifeDays == null) {
      warnings.push({ kind: "DEFAULT_SHELF_LIFE", prepId: p.id,
        text: `${p.name} has no shelf life of its own, so the venue's ${life} day${life === 1 ? "" : "s"} is assumed.` });
    }
    const need = new Map<string, number>();
    for (const n of p.needs) if (n.qty > 0) need.set(n.date, (need.get(n.date) ?? 0) + n.qty);

    const lots: { left: number; useBy: string; batch: ScheduledBatch }[] = [];
    for (const day of dates) {
      let want = need.get(day) ?? 0;
      if (want <= EPS) continue;
      for (const lot of lots) {
        if (lot.useBy < day || lot.left <= EPS) continue;
        const take = Math.min(lot.left, want);
        lot.left -= take;
        want -= take;
        if (!lot.batch.covers.includes(day)) lot.batch.covers.push(day);
        if (want <= EPS) break;
      }
      if (want <= EPS) continue;

      const useBy = addDays(day, life);
      let cover = want;
      for (const later of dates) if (later > day && later <= useBy) cover += need.get(later) ?? 0;
      const batches = Math.ceil(cover / p.batchYield - EPS);
      const batch: ScheduledBatch = {
        prepId: p.id, name: p.name, makeOn: day, batches, qty: batches * p.batchYield, unit: p.unit, useBy,
        covers: [day], minutes: p.minutesPerBatch === null ? null : p.minutesPerBatch * batches, earliest: day,
      };
      byDay.get(day)!.push(batch);
      lots.push({ left: batch.qty - want, useBy, batch });
    }

    for (const lot of lots) {
      const b = lot.batch;
      // Made earlier, it must still be in date on the last day it is used.
      const lastUse = b.covers[b.covers.length - 1];
      const firstPossible = addDays(lastUse, -life);
      b.earliest = dates.find((d) => d >= firstPossible && d <= b.makeOn) ?? b.makeOn;
      if (lot.left > EPS && lot.useBy <= last) {
        warnings.push({ kind: "WASTE", prepId: p.id, date: lot.useBy,
          text: `${fmt(lot.left)} ${p.unit} of ${p.name} made ${b.makeOn} passes its use-by on ${lot.useBy} unused: a smaller batch size would save it.` });
      }
    }
  }

  const days = dates.map((date) => {
    const batches = byDay.get(date)!;
    const minutes = batches.reduce((s, b) => s + (b.minutes ?? 0), 0);
    const untimed = batches.filter((b) => b.minutes === null).length;
    if (untimed > 0) {
      warnings.push({ kind: "UNTIMED", date,
        text: `${date}: ${untimed} batch${untimed === 1 ? " has" : "es have"} no prep time, so ${hours(minutes)} is a minimum.` });
    }
    if (opts.minutesPerDay !== null && minutes > opts.minutesPerDay) {
      const movable = batches.filter((b) => b.earliest < date && b.minutes);
      const hint = movable.length
        ? ` Could move earlier: ${movable.map((b) => `${b.name} (as early as ${b.earliest})`).join(", ")}.`
        : " Nothing on that day keeps long enough to be made earlier.";
      warnings.push({ kind: "OVER_CAPACITY", date,
        text: `${date} needs ${hours(minutes)} of prep against ${hours(opts.minutesPerDay)}.${hint}` });
    }
    return { date, batches, minutes, untimed };
  });

  return { days, warnings };
}

function fmt(n: number): string {
  return String(Math.round(n * 1000) / 1000);
}
