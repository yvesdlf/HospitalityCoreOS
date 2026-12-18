import { describe, it, expect } from "vitest";
import { metNoDays, metNoProvider, truncateCoordinate, validUserAgent, weatherAdapter, type WeatherDay } from "./weather";
import { MemoryRunLog, runAdapter } from "../integration-runner";

// Two local days in Europe/Oslo (UTC+1 in winter): hourly, then six-hourly.
function series(updated = "1999-02-28T06:00:00Z") {
  const rows: unknown[] = [];
  for (let h = 0; h < 30; h++) {
    const t = new Date(Date.UTC(1999, 1, 28, h - 1)).toISOString().replace(".000", "");
    rows.push({ time: t, data: {
      instant: { details: { air_temperature: h < 24 ? 2 + (h % 12) : 0 } },
      next_1_hours: { summary: { symbol_code: h === 12 ? "rain" : "cloudy" }, details: { precipitation_amount: 0.5 } },
      next_6_hours: { summary: { symbol_code: "cloudy" }, details: { precipitation_amount: 3 } },
    } });
  }
  for (const h of [29, 35, 41]) {
    const t = new Date(Date.UTC(1999, 1, 28, h)).toISOString().replace(".000", "");
    rows.push({ time: t, data: { instant: { details: { air_temperature: 7 } },
      next_6_hours: { summary: { symbol_code: "snow" }, details: { precipitation_amount: 1.2 } } } });
  }
  return { properties: { meta: { updated_at: updated }, timeseries: rows } };
}

describe("MET Norway days", () => {
  it("makes local days: high, low, rain summed hourly, symbol nearest noon", () => {
    const days = metNoDays(series(), "Europe/Oslo");
    expect(days[0]).toMatchObject({ date: "1999-02-28", tempMinC: 2, tempMaxC: 13, precipitationMm: 12, symbol: "rain", issuedAt: "1999-02-28T06:00:00Z" });
  });
  it("never counts a six-hour block over hours the hourly series already counted", () => {
    const day2 = metNoDays(series(), "Europe/Oslo").find((d) => d.date === "1999-03-01");
    // 6 hourly rows at 0.5 (local 00-05), then six-hourly blocks from 06:00 local.
    expect(day2?.precipitationMm).toBe(6.6);
  });
  it("drops a day the series only partly covers rather than report it short", () => {
    expect(metNoDays(series(), "Europe/Oslo").map((d) => d.date)).not.toContain("1999-03-02");
  });
  it("refuses a shape it does not know instead of inventing weather", () => {
    expect(() => metNoDays({ hello: 1 }, "UTC")).toThrow(/shape/);
  });
});

describe("the provider's terms", () => {
  it("cuts coordinates to four decimals", () => {
    expect(truncateCoordinate(59.913868123)).toBe(59.9138);
    expect(truncateCoordinate(-0.12345)).toBe(-0.1234);
  });
  it("wants a named User-Agent with a contact", () => {
    expect(validUserAgent("HospitalityCoreOS/1.0 github.com/example/repo")).toBe(true);
    expect(validUserAgent("curl/8.0")).toBe(false);
    expect(validUserAgent("MyTestApp/0.1 a@b.test")).toBe(false);
    expect(validUserAgent("")).toBe(false);
  });
  it("asks the fixed host, sends If-Modified-Since, and a 304 is nothing new", async () => {
    let seen: { url: string; headers?: Record<string, string> } | null = null;
    const p = metNoProvider({ lat: 59.913868, lon: 10.75, timeZone: "UTC", userAgent: "App/1 ops.example.test", ifModifiedSince: "Sun, 28 Feb 1999 06:00:00 GMT",
      fetch: async (url, init) => { seen = { url, headers: init?.headers }; return { status: 304, headers: { get: () => null }, json: async () => ({}) }; } });
    expect(await p.forecast()).toEqual([]);
    expect(seen!.url).toBe("https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=59.9138&lon=10.75");
    expect(seen!.headers?.["If-Modified-Since"]).toBe("Sun, 28 Feb 1999 06:00:00 GMT");
  });
  it("will not send a request without an identifying User-Agent", async () => {
    let called = false;
    const p = metNoProvider({ lat: 1, lon: 1, timeZone: "UTC", userAgent: "", fetch: async () => { called = true; throw new Error("no"); } });
    await expect(p.forecast()).rejects.toThrow(/User-Agent/);
    expect(called).toBe(false);
  });
});

describe("the weather run", () => {
  const ok = (updated: string) => metNoProvider({ lat: 59.9, lon: 10.7, timeZone: "Europe/Oslo", userAgent: "App/1 ops.example.test",
    fetch: async () => ({ status: 200, headers: { get: () => "Sun, 28 Feb 1999 06:00:00 GMT" }, json: async () => series(updated) }) });

  it("applies each day once per forecast issue, and a newer issue again", async () => {
    const log = new MemoryRunLog();
    const applied: WeatherDay[] = [];
    const first = await runAdapter(weatherAdapter(ok("1999-02-28T06:00:00Z"), async (d) => { applied.push(d); }), log);
    const again = await runAdapter(weatherAdapter(ok("1999-02-28T06:00:00Z"), async (d) => { applied.push(d); }), log);
    const newer = await runAdapter(weatherAdapter(ok("1999-02-28T12:00:00Z"), async (d) => { applied.push(d); }), log);
    expect([first.applied, again.applied, again.skipped, newer.applied]).toEqual([2, 0, 2, 2]);
  });

  it("a feed that is down fails the run, says why, and applies nothing", async () => {
    const down = metNoProvider({ lat: 1, lon: 1, timeZone: "UTC", userAgent: "App/1 ops.example.test",
      fetch: async () => ({ status: 503, headers: { get: () => null }, json: async () => ({}) }) });
    const applied: WeatherDay[] = [];
    const run = await runAdapter(weatherAdapter(down, async (d) => { applied.push(d); }), new MemoryRunLog());
    expect(run.outcome).toBe("FAILED");
    expect(run.error).toMatch(/busy or down/);
    expect(applied).toEqual([]);
  });
});

describe("symbol codes in words", () => {
  it("reads the provider's codes as a person would", async () => {
    const { symbolWords } = await import("./weather");
    expect(symbolWords("clearsky_day")).toBe("clear sky");
    expect(symbolWords("lightrainshowers_night")).toBe("light rain showers");
    expect(symbolWords("heavyrainandthunder")).toBe("heavy rain and thunder");
    expect(symbolWords("partlycloudy_day")).toBe("partly cloudy");
    expect(symbolWords("fog")).toBe("fog");
  });
});
