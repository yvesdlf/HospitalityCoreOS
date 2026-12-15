import { describe, it, expect } from "vitest";
import { MemoryRunLog, runAdapter, TransientError, type Adapter } from "./integration-runner";
import { adapterContract, failingApply } from "./adapters/adapter-contract";
import { tillTakingsAdapter, type TakingsRow, type TakingsDay } from "./adapters/till-takings";

const noSleep = async () => {};

interface Check { id: string; total: number }
function testAdapter(checks: Check[], sink: Check[] = []): Adapter<Check> {
  return {
    provider: "TEST",
    pull: async () => checks.map((c) => ({ ...c })),
    keyOf: (c) => `check:${c.id}`,
    apply: async (c) => {
      if (!Number.isFinite(c.total)) throw new Error("total is not a number");
      sink.push(c);
    },
    revive: (p) => p as Check,
  };
}

const CHECKS: Check[] = [{ id: "1", total: 12 }, { id: "2", total: 30 }, { id: "3", total: 7 }];

adapterContract("TEST", {
  make() {
    const sink: Check[] = [];
    return { adapter: testAdapter(CHECKS, sink), applied: () => sink };
  },
  failing: (mode) => failingApply(testAdapter(CHECKS), mode),
});

const ROWS: TakingsRow[] = [
  { date: "2026-12-01", outlet: "REST", channel: "DINE", gross: "1200.00", covers: "40" },
  { date: "2026-12-01", outlet: "BAR", channel: "DINE", gross: "300.00" },
  { date: "2026-12-02", outlet: "REST", channel: "DINE", gross: "980.50", covers: "33" },
];

adapterContract("TILL_FILE", {
  make() {
    const days: TakingsDay[] = [];
    return {
      adapter: tillTakingsAdapter({ pullRows: async () => ROWS, importDay: async (d) => { days.push(d); } }),
      applied: () => days,
    };
  },
  failing: (mode) => failingApply(tillTakingsAdapter({ pullRows: async () => ROWS, importDay: async () => {} }), mode),
});

describe("runAdapter", () => {
  it("gives up on a transient failure after the last attempt, and parks it with the count", async () => {
    const log = new MemoryRunLog();
    const always503: Adapter<Check> = { ...testAdapter(CHECKS.slice(0, 1)), apply: async () => { throw new TransientError("503"); } };
    const waits: number[] = [];
    const r = await runAdapter(always503, log, { maxAttempts: 4, sleep: async (ms) => { waits.push(ms); } });
    expect(r.parked).toBe(1);
    expect(log.letters[0].attempts).toBe(4);
    expect(waits).toEqual([500, 1000, 2000]);
  });

  it("does not retry a failure that will not change", async () => {
    const log = new MemoryRunLog();
    let calls = 0;
    const bad: Adapter<Check> = { ...testAdapter(CHECKS.slice(0, 1)), apply: async () => { calls += 1; throw new Error("bad data"); } };
    await runAdapter(bad, log, { sleep: noSleep });
    expect(calls).toBe(1);
  });

  it("fails the run, with the reason, when the pull fails", async () => {
    const log = new MemoryRunLog();
    const down: Adapter<Check> = { ...testAdapter(CHECKS), pull: async () => { throw new Error("the till did not answer"); } };
    const r = await runAdapter(down, log, { sleep: noSleep });
    expect(r.outcome).toBe("FAILED");
    expect(r.error).toBe("the till did not answer");
    expect(log.runs[0].error).toBe("the till did not answer");
  });

  it("tells the run log about an item it skipped, so the log counts the duplicate", async () => {
    const log = new MemoryRunLog();
    const recorded: string[] = [];
    const record = log.record.bind(log);
    log.record = async (run, key) => { recorded.push(key); return record(run, key); };
    await runAdapter(testAdapter(CHECKS), log, { sleep: noSleep });
    recorded.length = 0;
    await runAdapter(testAdapter(CHECKS), log, { sleep: noSleep });
    expect(recorded).toEqual(["check:1", "check:2", "check:3"]);
  });

  it("applies the same item once even if the pull sends it twice", async () => {
    const sink: Check[] = [];
    const r = await runAdapter(testAdapter([CHECKS[0], CHECKS[0]], sink), new MemoryRunLog(), { sleep: noSleep });
    expect(sink).toHaveLength(1);
    expect(r.skipped).toBe(1);
  });

  it("parks an item with no key rather than applying it unguarded", async () => {
    const sink: Check[] = [];
    const log = new MemoryRunLog();
    const r = await runAdapter({ ...testAdapter(CHECKS, sink), keyOf: (c) => (c.id === "2" ? "" : `check:${c.id}`) }, log, { sleep: noSleep });
    expect(sink.map((c) => c.id)).toEqual(["1", "3"]);
    expect(r.parked).toBe(1);
    expect(log.letters[0].error).toMatch(/no key/);
  });

  it("replays a requeued item first, and closes its letter", async () => {
    const log = new MemoryRunLog();
    const data: Check[] = [{ id: "9", total: Number.NaN }];
    const first = await runAdapter(testAdapter(data), log, { sleep: noSleep });
    expect(first.outcome).toBe("PARTIAL");

    // Somebody fixes the data at the source and requeues the letter.
    log.requeue("check:9");
    log.letters[0].payload = { id: "9", total: 9 };
    const sink: Check[] = [];
    const second = await runAdapter(testAdapter([], sink), log, { sleep: noSleep, retryOf: first.runId });
    expect(second.replayed).toBe(1);
    expect(second.outcome).toBe("SUCCEEDED");
    expect(log.letters[0].status).toBe("REPLAYED");
    expect(log.runs[1].retryOf).toBe(first.runId);
    expect(log.runs[0].status).toBe("PARTIAL");
  });

  it("finishes its run, FAILED and saying why, when the run log itself fails part-way", async () => {
    const log = new MemoryRunLog();
    log.record = async () => { throw new Error("connection to the database lost"); };
    const r = await runAdapter(testAdapter(CHECKS), log, { sleep: noSleep });
    expect(r.outcome).toBe("FAILED");
    expect(r.error).toMatch(/connection to the database lost/);
    expect(log.runs[0].status).toBe("FAILED");
    await expect(runAdapter(testAdapter(CHECKS), new MemoryRunLog(), { sleep: noSleep })).resolves.toBeTruthy();
  });

  it("refuses to start while a run is still going", async () => {
    const log = new MemoryRunLog();
    await log.start();
    await expect(runAdapter(testAdapter(CHECKS), log, { sleep: noSleep })).rejects.toThrow(/already running/);
  });
});

describe("till takings", () => {
  it("lets a corrected day through, and skips the same day sent again", async () => {
    const log = new MemoryRunLog();
    const days: TakingsDay[] = [];
    let rows = ROWS;
    const adapter = tillTakingsAdapter({ pullRows: async () => rows, importDay: async (d) => { days.push(d); } });
    await runAdapter(adapter, log, { sleep: noSleep });
    expect(days).toHaveLength(2);

    rows = ROWS.map((r) => (r.date === "2026-12-02" ? { ...r, gross: "990.50" } : r));
    const again = await runAdapter(adapter, log, { sleep: noSleep });
    expect(again.applied).toBe(1);
    expect(again.skipped).toBe(1);
    expect(days.at(-1)!.rows[0].gross).toBe("990.50");
  });

  it("does not care what order the rows of a day arrive in", async () => {
    const a = tillTakingsAdapter({ pullRows: async () => ROWS, importDay: async () => {} });
    const b = tillTakingsAdapter({ pullRows: async () => [...ROWS].reverse(), importDay: async () => {} });
    const ka = (await a.pull()).map(a.keyOf);
    const kb = (await b.pull()).map(b.keyOf);
    expect(kb).toEqual(ka);
  });
});
