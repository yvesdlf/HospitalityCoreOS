import { describe, it, expect } from "vitest";
import { enqueue, flush, settle, Refused, type PendingCount, type SendAnswer } from "./offline-sync";

const T = "2026-12-15T08:00:00Z";
const T2 = "2026-12-15T08:05:00Z";

describe("enqueue", () => {
  it("keeps one change per line, the latest figure against the first version seen", () => {
    let q: PendingCount[] = [];
    q = enqueue(q, { lineId: "a", qty: 4, baseVersion: 2 }, T);
    q = enqueue(q, { lineId: "b", qty: 1, baseVersion: 1 }, T);
    q = enqueue(q, { lineId: "a", qty: 5, baseVersion: 2 }, T2);
    expect(q).toEqual([
      { lineId: "b", qty: 1, baseVersion: 1, queuedAt: T },
      { lineId: "a", qty: 5, baseVersion: 2, queuedAt: T2 },
    ]);
  });

  it("keeps a cleared count as null, not zero", () => {
    expect(enqueue([], { lineId: "a", qty: null, baseVersion: 1 }, T)[0].qty).toBeNull();
  });
});

describe("flush", () => {
  const q: PendingCount[] = [
    { lineId: "a", qty: 4, baseVersion: 1, queuedAt: T },
    { lineId: "b", qty: 0, baseVersion: 3, queuedAt: T },
    { lineId: "c", qty: 9, baseVersion: 1, queuedAt: T },
  ];

  it("sends everything, and says which were saved at which version", async () => {
    const r = await flush(q, async (p) => ({ status: "SAVED", version: p.baseVersion + 1 }));
    expect(r.saved.map((s) => `${s.lineId}@${s.version}`)).toEqual(["a@2", "b@4", "c@2"]);
    expect(settle(q, r)).toEqual([]);
  });

  it("stops when the connection goes, keeping what was not answered", async () => {
    const r = await flush(q, async (p) => {
      if (p.lineId === "b") throw new TypeError("Failed to fetch");
      return { status: "SAVED", version: 2 };
    });
    expect(r.stopped).toMatch(/Failed to fetch/);
    expect(settle(q, r).map((p) => p.lineId)).toEqual(["b", "c"]);
  });

  // Hours offline is long enough for a sign-in to expire, and a 5xx or a
  // timeout says nothing about the count. Dropping on those loses the figure.
  for (const [what, err] of [
    ["an expired sign-in", new Error("JWT expired")],
    ["a server error", new Error("503 Service Unavailable")],
    ["a timeout", new Error("The operation was aborted")],
  ] as const) {
    it(`keeps the count on ${what}`, async () => {
      const r = await flush(q, async () => { throw err; });
      expect(r.refused).toEqual([]);
      expect(settle(q, r)).toEqual(q);
    });
  }

  it("turns a conflict into a notice with both figures, and does not retry it", async () => {
    const send = async (p: PendingCount): Promise<SendAnswer> => p.lineId === "b"
      ? { status: "CONFLICT", version: 5, counted_qty: "2.00000", counted_by: "sam@example.test", counted_at: T }
      : { status: "SAVED", version: 2 };
    const r = await flush(q, send);
    expect(r.conflicts).toEqual([{ lineId: "b", mine: 0, theirs: 2, theirsBy: "sam@example.test", theirsAt: T, version: 5 }]);
    expect(settle(q, r)).toEqual([]);
  });

  it("drops a count only on the database's own refusal, with its reason, and carries on", async () => {
    const r = await flush(q, async (p) => {
      if (p.lineId === "a") throw new Refused("this count is cancelled and its lines can no longer change");
      return { status: "SAVED", version: 2 };
    });
    expect(r.refused).toEqual([{ lineId: "a", mine: 4, reason: "this count is cancelled and its lines can no longer change" }]);
    expect(r.saved.map((s) => s.lineId)).toEqual(["b", "c"]);
    expect(settle(q, r)).toEqual([]);
  });
});

describe("settle", () => {
  it("keeps a figure typed while the send was in flight, rebased on the version just saved", async () => {
    let live = enqueue([], { lineId: "a", qty: 4, baseVersion: 1 }, T);
    const snapshot = live;
    const r = await flush(snapshot, async () => {
      live = enqueue(live, { lineId: "a", qty: 6, baseVersion: 1 }, T2); // typed meanwhile
      return { status: "SAVED", version: 2 };
    });
    expect(settle(live, r)).toEqual([{ lineId: "a", qty: 6, baseVersion: 2, queuedAt: T2 }]);
  });

  it("keeps a line added while the send was in flight", async () => {
    let live = enqueue([], { lineId: "a", qty: 4, baseVersion: 1 }, T);
    const r = await flush(live, async () => {
      live = enqueue(live, { lineId: "z", qty: 1, baseVersion: 1 }, T2);
      return { status: "SAVED", version: 2 };
    });
    expect(settle(live, r).map((p) => p.lineId)).toEqual(["z"]);
  });
});
