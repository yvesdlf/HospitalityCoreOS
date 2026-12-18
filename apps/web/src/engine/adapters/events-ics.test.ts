import { describe, it, expect } from "vitest";
import { checkFeedUrl, icsAdapter, parseCalendar, type FeedEvent } from "./events-ics";
import { MemoryRunLog, runAdapter } from "../integration-runner";

const CAL = [
  "BEGIN:VCALENDAR", "VERSION:2.0",
  "BEGIN:VEVENT", "UID:m-1", "DTSTART;VALUE=DATE:19990310", "SUMMARY:City marathon\\, 10th edition", "END:VEVENT",
  "BEGIN:VEVENT", "UID:f-2", "DTSTART;VALUE=DATE:19990312", "DTEND;VALUE=DATE:19990315", "SUMMARY:Food fair", "END:VEVENT",
  "BEGIN:VEVENT", "UID:c-3", "DTSTART:19990320T230000Z", "SUMMARY:Late concert that is", " folded", "END:VEVENT",
  "BEGIN:VEVENT", "UID:x-4", "DTSTART;VALUE=DATE:19990321", "STATUS:CANCELLED", "SUMMARY:Parade", "END:VEVENT",
  "BEGIN:VEVENT", "DTSTART;VALUE=DATE:19990322", "SUMMARY:No uid", "END:VEVENT",
  "BEGIN:VEVENT", "UID:r-5", "DTSTART;VALUE=DATE:19990323", "RRULE:FREQ=WEEKLY", "SUMMARY:Market", "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n");

describe("reading a calendar", () => {
  const { events, skipped } = parseCalendar(CAL, "Asia/Dubai");
  it("reads a dated event and unescapes its name", () => {
    expect(events.find((e) => e.uid === "m-1")).toMatchObject({ date: "1999-03-10", name: "City marathon, 10th edition", cancelled: false });
  });
  it("makes one day per day of a multi-day event, the end date not included", () => {
    expect(events.filter((e) => e.uid.startsWith("f-2@")).map((e) => e.date)).toEqual(["1999-03-12", "1999-03-13", "1999-03-14"]);
  });
  it("places a UTC time on the venue's own day and unfolds long lines", () => {
    expect(events.find((e) => e.uid === "c-3")).toMatchObject({ date: "1999-03-21", name: "Late concert that isfolded" });
  });
  it("carries a cancellation through, so the database can decide what to do", () => {
    expect(events.find((e) => e.uid === "x-4")?.cancelled).toBe(true);
  });
  it("says what it could not read, never drops it silently", () => {
    expect(skipped.map((s) => s.reason)).toEqual([expect.stringMatching(/no UID/), expect.stringMatching(/RRULE/)]);
  });
});

describe("where the server may be sent", () => {
  it("only to a public https address", () => {
    expect(checkFeedUrl("https://events.example.org/cal.ics").hostname).toBe("events.example.org");
    for (const bad of ["http://events.example.org/c.ics", "https://localhost/c.ics", "https://169.254.169.254/latest", "https://[::1]/c", "https://kong/c", "https://db.internal/c", "https://u:p@events.example.org/c"]) {
      expect(() => checkFeedUrl(bad), bad).toThrow();
    }
  });
});

describe("the calendar run", () => {
  const feed = (text: string, status = 200) => async () => ({ status, text: async () => text });
  it("applies each event once, and a rename again", async () => {
    const log = new MemoryRunLog();
    const applied: FeedEvent[] = [];
    const run = (text: string, today = "1999-03-01") => runAdapter(icsAdapter({ url: "https://events.example.org/c.ics", timeZone: "UTC", userAgent: "App/1 x.test", today, fetch: feed(text), record: async (e) => { applied.push(e); } }), log);
    expect((await run(CAL)).applied).toBe(7);
    expect((await run(CAL)).applied).toBe(0);
    expect((await run(CAL.replace("Food fair", "Food festival"))).applied).toBe(3);
  });

  it("goes back to an earlier state: a versioned event by its version, an unversioned one on the next day's pull", async () => {
    const log = new MemoryRunLog();
    const applied: FeedEvent[] = [];
    const ev = (status: string, seq: number) => ["BEGIN:VCALENDAR", "BEGIN:VEVENT", "UID:v-1", "DTSTART;VALUE=DATE:19990310",
      `SEQUENCE:${seq}`, `STATUS:${status}`, "SUMMARY:Parade", "END:VEVENT", "END:VCALENDAR"].join("\r\n");
    const run = (text: string, today: string) => runAdapter(icsAdapter({ url: "https://events.example.org/c.ics", timeZone: "UTC", userAgent: "App/1 x.test", today, fetch: feed(text), record: async (e) => { applied.push(e); } }), log);
    await run(ev("CONFIRMED", 0), "1999-03-01");
    await run(ev("CANCELLED", 1), "1999-03-01");
    expect((await run(ev("CONFIRMED", 2), "1999-03-01")).applied).toBe(1);
    expect(applied.map((e) => e.cancelled)).toEqual([false, true, false]);

    const plain = (name: string) => CAL.replace("City marathon\\, 10th edition", name);
    await run(plain("A"), "1999-03-01");
    await run(plain("B"), "1999-03-01");
    expect((await run(plain("A"), "1999-03-01")).applied).toBe(0);
    expect((await run(plain("A"), "1999-03-02")).applied).toBeGreaterThan(0);
  });

  it("tells the caller every identifier the calendar had, for removing what it no longer has", async () => {
    let seen: string[] = [];
    await runAdapter(icsAdapter({ url: "https://events.example.org/c.ics", timeZone: "UTC", userAgent: "App/1 x.test", today: "1999-03-01", fetch: feed(CAL), record: async () => {}, onParsed: (u) => { seen = u; } }), new MemoryRunLog());
    expect(seen).toContain("f-2@1999-03-13");
    expect(seen).toContain("m-1");
  });

  it("will not fetch without an identifying User-Agent", async () => {
    const r = await runAdapter(icsAdapter({ url: "https://events.example.org/c.ics", timeZone: "UTC", userAgent: "", today: "1999-03-01", fetch: feed(CAL), record: async () => {} }), new MemoryRunLog());
    expect(r.error).toMatch(/User-Agent/);
  });
  it("a page that is not a calendar fails the run and writes nothing", async () => {
    const applied: FeedEvent[] = [];
    const r = await runAdapter(icsAdapter({ url: "https://events.example.org/c.ics", timeZone: "UTC", userAgent: "App/1 x.test", today: "1999-03-01", fetch: feed("<html>login</html>"), record: async (e) => { applied.push(e); } }), new MemoryRunLog());
    expect([r.outcome, applied.length]).toEqual(["FAILED", 0]);
    expect(r.error).toMatch(/did not return a calendar/);
  });
});
