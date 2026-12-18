// ---------------------------------------------------------------------------
// Events: a calendar feed (iCalendar, RFC 5545) into known_events (INT-008)
// ---------------------------------------------------------------------------
// No events provider is chosen on anybody's behalf: there is no free,
// licensed one, and the calendars a venue actually cares about (the city's,
// the stadium's, the conference centre's) already publish .ics feeds. So the
// venue names the feed, and this reads it.
//
// Only what the forecast needs is read: UID, DTSTART (a date, or a time read
// in the venue's zone), SUMMARY and STATUS. An event over several days is
// one item per day, keyed UID@date, so each day can carry its own covers
// adjustment. Lines are unfolded (RFC 5545 3.1) and text unescaped (3.3.11).
// A recurring event (RRULE) is not expanded: it is taken as its first date
// and the run says how many it skipped, rather than guessing at a rule.
//
// Keys and going back. integration_items applies a key once, forever, so a
// key must only ever move forward: if a feed went A → B → A, a key made of
// the content alone would skip the second A as a duplicate, and an event
// cancelled then reinstated would stay cancelled. Where the feed versions
// its events (SEQUENCE, LAST-MODIFIED, RFC 5545 3.8.7) the key is that
// version. Where it does not, the key carries the day of the pull, so the
// worst case is a same-day flip-flop that corrects itself on the next day's
// pull; record_feed_event is itself idempotent, so re-applying costs nothing.
//
// What the feed no longer has is removed afterwards by reconcile_feed_events
// (0272), from the list of identifiers this pull saw (onParsed).
//
// The feed is fetched over https only, without following redirects, and the
// caller's fetch reads at most a megabyte (feeds-pull caps the stream; this
// file refuses anything longer it is handed). The address is an
// administrator's, but the fetching is done by the server, so names that are
// plainly a machine or an IP are refused. A public name that resolves to a
// private address is not caught here; that is the residual risk.
//
// No imports beyond types, for the scheduled function's copy.
// ---------------------------------------------------------------------------

import type { Adapter } from "../integration-runner";

export interface FeedEvent {
  key: string;
  /** SEQUENCE and LAST-MODIFIED where the feed gives them. */
  version: string | null;
  uid: string;
  date: string;
  name: string;
  cancelled: boolean;
}

export interface ParsedCalendar {
  events: FeedEvent[];
  /** Lines that could not be read, by reason, so nothing is dropped silently. */
  skipped: { uid: string | null; reason: string }[];
}

export const MAX_FEED_BYTES = 1_000_000;
const MAX_DAYS_PER_EVENT = 31;

function unfold(text: string): string[] {
  return text.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "").split("\n");
}

function unescapeText(v: string): string {
  return v.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();
}

function localDate(iso: string, timeZone: string): string {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" });
  return f.format(new Date(iso));
}

/** DTSTART/DTEND to a local date. Floating times are taken as the venue's own. */
function readDate(params: string, value: string, timeZone: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (!h || /VALUE=DATE(?!-)/i.test(params)) return `${y}-${mo}-${d}`;
  if (z) return localDate(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`, timeZone);
  return `${y}-${mo}-${d}`;
}

function addDays(date: string, n: number): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
}

export function parseCalendar(text: string, timeZone: string): ParsedCalendar {
  const events: FeedEvent[] = [];
  const skipped: ParsedCalendar["skipped"] = [];
  let cur: Record<string, { params: string; value: string }> | null = null;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT$/i.test(line.trim())) { cur = {}; continue; }
    if (/^END:VEVENT$/i.test(line.trim())) {
      if (cur) finish(cur);
      cur = null;
      continue;
    }
    if (!cur) continue;
    const m = /^([A-Za-z-]+)((?:;[^:]*)?):(.*)$/.exec(line);
    if (!m) continue;
    const name = m[1].toUpperCase();
    if (!(name in cur)) cur[name] = { params: m[2], value: m[3] };
  }
  return { events, skipped };

  function finish(ev: Record<string, { params: string; value: string }>) {
    const uid = ev.UID?.value.trim() || null;
    if (!uid) { skipped.push({ uid: null, reason: "an event with no UID cannot be followed from one pull to the next" }); return; }
    const start = ev.DTSTART ? readDate(ev.DTSTART.params, ev.DTSTART.value, timeZone) : null;
    if (!start) { skipped.push({ uid, reason: "no start date that could be read" }); return; }
    const cancelled = (ev.STATUS?.value.trim().toUpperCase() ?? "") === "CANCELLED";
    const name = ev.SUMMARY ? unescapeText(ev.SUMMARY.value) : "";
    if (!name && !cancelled) { skipped.push({ uid, reason: "no name" }); return; }
    const version = [ev.SEQUENCE?.value.trim(), ev["LAST-MODIFIED"]?.value.trim()].filter(Boolean).join("/") || null;
    if (ev.RRULE) skipped.push({ uid, reason: "repeats (RRULE): only its first date was taken" });

    // DTEND of an all-day event is exclusive (RFC 5545 3.6.1).
    let days = 1;
    if (ev.DTEND) {
      const end = readDate(ev.DTEND.params, ev.DTEND.value, timeZone);
      const allDay = !/T/.test(ev.DTSTART.value);
      if (end) {
        const span = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86_400_000);
        days = Math.max(1, allDay ? span : span + 1);
      }
    }
    if (days > MAX_DAYS_PER_EVENT) {
      skipped.push({ uid, reason: `runs ${days} days; only the first ${MAX_DAYS_PER_EVENT} were taken` });
      days = MAX_DAYS_PER_EVENT;
    }
    for (let i = 0; i < days; i++) {
      const date = addDays(start, i);
      const dayUid = days === 1 ? uid : `${uid}@${date}`;
      const content = `${cancelled ? "cancelled" : name}:${date}`;
      events.push({ key: version ? `event:${dayUid}:v${version}:${content}` : `event:${dayUid}:${content}`, version, uid: dayUid, date, name, cancelled });
    }
  }
}

/** Refuses an address the server should not be sent to fetch. */
export function checkFeedUrl(raw: string): URL {
  const u = new URL(raw);
  if (u.protocol !== "https:") throw new Error("a calendar feed must be an https address");
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".internal") || h.endsWith(".local")
      || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[") || !h.includes(".")) {
    throw new Error("a calendar feed must be a public web address, not a machine or an IP address");
  }
  if (u.username || u.password) throw new Error("a calendar address must not carry a user name or password");
  return u;
}

class FeedTransient extends Error {
  readonly transient = true;
}

type Fetch = (url: string, init?: { headers?: Record<string, string>; redirect?: "error" }) => Promise<{
  status: number;
  text(): Promise<string>;
}>;

export interface IcsOptions {
  url: string;
  timeZone: string;
  userAgent: string;
  /** The day of this pull (YYYY-MM-DD), for the key of an event with no version. */
  today: string;
  fetch: Fetch;
  record(ev: FeedEvent): Promise<void>;
  /** Told what was skipped, so the run can say so. */
  onSkipped?(skipped: ParsedCalendar["skipped"]): void;
  /** Every identifier the calendar had, for reconcile_feed_events. */
  onParsed?(uids: string[]): void;
}

export function icsAdapter(o: IcsOptions): Adapter<FeedEvent> {
  return {
    provider: "EVENTS_ICS",
    async pull() {
      if (!o.userAgent.trim()) throw new Error("the calendar feed needs an identifying User-Agent (set WEATHER_USER_AGENT)");
      const url = checkFeedUrl(o.url);
      const res = await o.fetch(url.toString(), { headers: { "User-Agent": o.userAgent, Accept: "text/calendar" }, redirect: "error" });
      if (res.status === 429 || res.status >= 500) throw new FeedTransient(`the calendar is busy or down (HTTP ${res.status})`);
      if (res.status !== 200) throw new Error(`the calendar answered HTTP ${res.status}`);
      const text = await res.text();
      if (text.length > MAX_FEED_BYTES) throw new Error("the calendar is larger than a megabyte; use a feed of the coming months only");
      if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error("that address did not return a calendar (.ics)");
      const parsed = parseCalendar(text, o.timeZone);
      if (parsed.skipped.length) o.onSkipped?.(parsed.skipped);
      o.onParsed?.([...new Set(parsed.events.map((e) => e.uid))]);
      return parsed.events.map((e) => (e.version ? e : { ...e, key: `${e.key}@${o.today}` }));
    },
    // A rename or a cancellation is a new key, so it is applied; the same
    // event pulled twice unchanged is not.
    keyOf: (e) => e.key,
    apply: (e) => o.record(e),
    revive: (payload) => payload as FeedEvent,
  };
}
