// ---------------------------------------------------------------------------
// Weather: a day's forecast from MET Norway's Locationforecast (INT-008)
// ---------------------------------------------------------------------------
// Chosen because it is free including for commercial use, under CC BY 4.0
// (api.met.no/doc/TermsOfService, read 2026-12-18). Its terms, each kept here:
//
//   - every request identifies the application in User-Agent, with a way to
//     reach whoever runs it. Generic or missing ones get 403. The runner
//     refuses to start without one rather than sending a made-up string.
//   - coordinates to four decimals at most (five or more is a 403).
//   - send the last Last-Modified back as If-Modified-Since; 304 means the
//     forecast has not changed, so there is nothing to apply.
//   - HTTPS only. The host is fixed here, not a setting, so a connection
//     cannot be pointed at anything else.
//   - credit MET Norway wherever the data is shown (the attribution below).
//
// The compact product is GeoJSON: properties.meta.updated_at is when the
// forecast was issued, and properties.timeseries[] is hourly then six-hourly,
// in UTC, each with data.instant.details.air_temperature and, where the
// period exists, data.next_1_hours / next_6_hours with summary.symbol_code
// and details.precipitation_amount.
//
// A day is the venue's local day, not UTC's. Its high and low are the
// extremes of the instant temperatures that fall in it; its rain is the sum
// of next_1_hours amounts, falling back to next_6_hours where the hourly
// series has ended (never both for the same hours, which would double it);
// its symbol is the one nearest local noon. A day only partly covered by the
// series (the last one) is dropped rather than reported short.
//
// Each day is an item keyed on its date and the issue time, so a newer
// forecast is applied and the same one fetched twice is not.
//
// No imports beyond types, for the scheduled function's copy
// (scripts/sync-edge-engine.mjs).
// ---------------------------------------------------------------------------

import type { Adapter } from "../integration-runner";

export const METNO_HOST = "https://api.met.no";
export const METNO_ATTRIBUTION = "Weather forecast from MET Norway (api.met.no), CC BY 4.0";

export interface WeatherDay {
  date: string;
  tempMinC: number | null;
  tempMaxC: number | null;
  precipitationMm: number | null;
  symbol: string | null;
  issuedAt: string;
  lastModified: string | null;
}

/** What a weather feed must do; another provider is another of these. */
export interface WeatherProvider {
  readonly name: string;
  readonly attribution: string;
  forecast(): Promise<WeatherDay[]>;
}

class WeatherTransient extends Error {
  readonly transient = true;
}

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  status: number;
  headers: { get(name: string): string | null };
  json(): Promise<unknown>;
}>;

/** Four decimals at most, cut rather than rounded, as the provider's terms ask. */
export function truncateCoordinate(n: number): number {
  return Math.trunc(n * 10_000) / 10_000;
}

/** A User-Agent with a name and something after it to reach somebody by. */
export function validUserAgent(ua: string | null | undefined): boolean {
  if (!ua) return false;
  const parts = ua.trim().split(/\s+/);
  return parts.length >= 2 && /^[A-Za-z][\w.-]*\/[\w.-]+$/.test(parts[0]) && !/^MyTestApp\//i.test(parts[0]);
}

function localParts(iso: string, timeZone: string): { date: string; hour: number } {
  const f = new Intl.DateTimeFormat("en-CA", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  });
  const p = Object.fromEntries(f.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** The provider's response turned into whole local days. */
export function metNoDays(body: unknown, timeZone: string, lastModified: string | null = null): WeatherDay[] {
  const props = (body as { properties?: { meta?: { updated_at?: string }; timeseries?: unknown[] } })?.properties;
  const issuedAt = props?.meta?.updated_at;
  if (!issuedAt || !Array.isArray(props?.timeseries)) {
    throw new Error("the weather service answered in a shape this adapter does not know");
  }
  interface Acc { temps: number[]; rain: number; rainKnown: boolean; coveredUntil: number; symbol: string | null; noonGap: number; hours: Set<number> }
  const days = new Map<string, Acc>();
  // Rain is attributed hour by hour so a six-hour block never adds to hours
  // the hourly series already counted.
  let rainCoveredUntil = 0;
  for (const row of props.timeseries as { time: string; data?: Record<string, any> }[]) {
    const t = Date.parse(row.time);
    if (Number.isNaN(t)) continue;
    const { date, hour } = localParts(row.time, timeZone);
    const acc = days.get(date) ?? { temps: [], rain: 0, rainKnown: false, coveredUntil: 0, symbol: null, noonGap: 99, hours: new Set<number>() };
    days.set(date, acc);
    acc.hours.add(hour);
    const temp = row.data?.instant?.details?.air_temperature;
    if (typeof temp === "number") acc.temps.push(temp);
    const n1 = row.data?.next_1_hours;
    const n6 = row.data?.next_6_hours;
    const period = n1 ?? n6;
    const symbol = period?.summary?.symbol_code;
    if (typeof symbol === "string" && Math.abs(hour - 12) < acc.noonGap) {
      acc.symbol = symbol;
      acc.noonGap = Math.abs(hour - 12);
    }
    if (t >= rainCoveredUntil) {
      const amount1 = n1?.details?.precipitation_amount;
      const amount6 = n6?.details?.precipitation_amount;
      if (typeof amount1 === "number") {
        acc.rain += amount1; acc.rainKnown = true; rainCoveredUntil = t + 3_600_000;
      } else if (typeof amount6 === "number") {
        acc.rain += amount6; acc.rainKnown = true; rainCoveredUntil = t + 6 * 3_600_000;
      }
    }
  }
  const out: WeatherDay[] = [];
  for (const [date, acc] of days) {
    // Whole days only: the series must reach both the morning and the night.
    const hours = [...acc.hours];
    if (Math.min(...hours) > 6 || Math.max(...hours) < 18 || acc.temps.length === 0) continue;
    out.push({
      date,
      tempMinC: round1(Math.min(...acc.temps)),
      tempMaxC: round1(Math.max(...acc.temps)),
      precipitationMm: acc.rainKnown ? round1(acc.rain) : null,
      symbol: acc.symbol,
      issuedAt,
      lastModified,
    });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

export interface MetNoOptions {
  lat: number;
  lon: number;
  timeZone: string;
  userAgent: string;
  /** The Last-Modified of the forecast already held, if any. */
  ifModifiedSince?: string | null;
  fetch: Fetch;
  record(day: WeatherDay): Promise<void>;
}

export function metNoProvider(o: Omit<MetNoOptions, "record">): WeatherProvider {
  return {
    name: "MET Norway",
    attribution: METNO_ATTRIBUTION,
    async forecast() {
      if (!validUserAgent(o.userAgent)) {
        throw new Error("the weather feed needs an identifying User-Agent with a contact (set WEATHER_USER_AGENT)");
      }
      if (!(Math.abs(o.lat) <= 90 && Math.abs(o.lon) <= 180)) throw new Error("the coordinates are off the globe");
      const url = `${METNO_HOST}/weatherapi/locationforecast/2.0/compact?lat=${truncateCoordinate(o.lat)}&lon=${truncateCoordinate(o.lon)}`;
      const headers: Record<string, string> = { "User-Agent": o.userAgent, Accept: "application/json" };
      if (o.ifModifiedSince) headers["If-Modified-Since"] = o.ifModifiedSince;
      const res = await o.fetch(url, { headers });
      if (res.status === 304) return [];
      if (res.status === 429 || res.status >= 500) throw new WeatherTransient(`the weather service is busy or down (HTTP ${res.status})`);
      if (res.status === 403) throw new Error("the weather service refused the request (HTTP 403): check the User-Agent and the coordinates");
      if (res.status !== 200 && res.status !== 203) throw new Error(`the weather service answered HTTP ${res.status}`);
      return metNoDays(await res.json(), o.timeZone, res.headers.get("last-modified"));
    },
  };
}

export function weatherAdapter(provider: WeatherProvider, record: (day: WeatherDay) => Promise<void>): Adapter<WeatherDay> {
  return {
    provider: "WEATHER_METNO",
    pull: () => provider.forecast(),
    keyOf: (d) => `weather:${d.date}:${d.issuedAt}`,
    apply: (d) => record(d),
    revive: (payload) => payload as WeatherDay,
  };
}

/** MET Norway's symbol codes ("lightrainshowers_day") in words ("light rain showers"). */
export function symbolWords(code: string | null | undefined): string {
  if (!code) return "";
  return code
    .replace(/_(day|night|polartwilight)$/, "")
    .replace(/andthunder/, " and thunder")
    .replace(/^(clear|fair|partly|light|heavy)(?=\w)/, "$1 ")
    .replace(/(rain|sleet|snow)(showers)/, "$1 $2")
    .replace(/sky$/, " sky")
    .replace(/\s+/g, " ")
    .trim();
}
