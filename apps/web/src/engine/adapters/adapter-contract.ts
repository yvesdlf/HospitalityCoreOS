// ---------------------------------------------------------------------------
// The contract every adapter is tested against (INT-001)
// ---------------------------------------------------------------------------
// An adapter's own tests say it talks to its provider. These say it can be run
// safely: run twice it applies nothing the second time, its keys do not change
// between pulls, a bad item is parked rather than stopping the run, and a
// parked item can be read back for a replay. A new adapter is not finished
// until it passes them, the same way a new trigger is not finished until the
// database suite covers it.
// ---------------------------------------------------------------------------

import { describe, it, expect } from "vitest";
import { MemoryRunLog, runAdapter, TransientError, type Adapter } from "../integration-runner";

export interface ContractSubject<T> {
  /** A fresh adapter over the same provider data each call, and what it applied. */
  make(): { adapter: Adapter<T>; applied: () => unknown[] };
  /** An adapter whose apply fails for every item: `transient` once, or for good. */
  failing(mode: "transient-once" | "permanent"): Adapter<T>;
}

const noSleep = async () => {};

export function adapterContract<T>(name: string, subject: ContractSubject<T>) {
  describe(`adapter contract: ${name}`, () => {
    it("gives each item a key, the same on every pull, and no two items the same key", async () => {
      const { adapter } = subject.make();
      const a = (await adapter.pull()).map((i) => adapter.keyOf(i));
      const b = (await adapter.pull()).map((i) => adapter.keyOf(i));
      expect(a.length).toBeGreaterThan(0);
      expect(a.every((k) => typeof k === "string" && k.length > 0)).toBe(true);
      expect(new Set(a).size).toBe(a.length);
      expect(b).toEqual(a);
    });

    it("applies nothing the second time it is run", async () => {
      const log = new MemoryRunLog();
      const { adapter, applied } = subject.make();
      const first = await runAdapter(adapter, log, { sleep: noSleep });
      const second = await runAdapter(adapter, log, { sleep: noSleep });
      expect(first.outcome).toBe("SUCCEEDED");
      expect(first.applied).toBeGreaterThan(0);
      expect(second.applied).toBe(0);
      expect(second.skipped).toBe(first.applied);
      expect(applied()).toHaveLength(first.applied);
    });

    it("retries a transient failure and gets there", async () => {
      const log = new MemoryRunLog();
      const result = await runAdapter(subject.failing("transient-once"), log, { sleep: noSleep });
      expect(result.parked).toBe(0);
      expect(result.applied).toBeGreaterThan(0);
      expect(result.outcome).toBe("SUCCEEDED");
    });

    it("parks an item that fails for good, finishes the run, and says PARTIAL", async () => {
      const log = new MemoryRunLog();
      const result = await runAdapter(subject.failing("permanent"), log, { sleep: noSleep });
      expect(result.applied).toBe(0);
      expect(result.parked).toBeGreaterThan(0);
      expect(result.outcome).toBe("PARTIAL");
      expect(log.letters.every((l) => l.error.length > 0 && l.attempts === 1)).toBe(true);
    });

    it("reads a parked item back, so a person can have it tried again", async () => {
      const { adapter } = subject.make();
      expect(adapter.revive).toBeTypeOf("function");
      for (const item of await adapter.pull()) {
        const back = adapter.revive!(JSON.parse(JSON.stringify(item)));
        expect(adapter.keyOf(back)).toBe(adapter.keyOf(item));
      }
    });
  });
}

/** Wraps an adapter so apply fails as asked. */
export function failingApply<T>(base: Adapter<T>, mode: "transient-once" | "permanent"): Adapter<T> {
  const failedOnce = new Set<string>();
  return {
    ...base,
    apply: async (item) => {
      const key = base.keyOf(item);
      if (mode === "permanent") throw new Error(`refused: ${key}`);
      if (!failedOnce.has(key)) { failedOnce.add(key); throw new TransientError("the provider said 503"); }
      return base.apply(item);
    },
  };
}
