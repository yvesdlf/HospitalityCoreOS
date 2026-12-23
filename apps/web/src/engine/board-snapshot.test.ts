import { describe, expect, it } from "vitest";
import { makeBoardSnapshot, parseBoardSnapshot, snapshotAge, type SnapshotRoom } from "./board-snapshot";

const room: SnapshotRoom = {
  roomId: "r1", roomNumber: "101", floor: "1", state: "DIRTY", occupancy: "DEPARTURE", outOfOrder: false,
  guestFlags: ["VIP"], taskKind: "DEPARTURE", taskStatus: "PENDING", attendant: "Ana", roomTypeName: "Standard", jobsBlocking: 0,
};
const who = { orgId: "o1", userId: "u1" };
const now = new Date("2026-12-23T08:00:00Z");
const raw = JSON.stringify(makeBoardSnapshot([room], who, "2026-12-23", now));

describe("room board snapshot", () => {
  it("reads back the board it saved", () => {
    const s = parseBoardSnapshot(raw, { ...who, venueDay: "2026-12-23" });
    expect(s?.rooms[0]).toEqual(room);
    expect(s?.takenAt).toBe(now.toISOString());
  });
  it("refuses another venue's or another person's board", () => {
    expect(parseBoardSnapshot(raw, { orgId: "o2", userId: "u1", venueDay: "2026-12-23" })).toBeNull();
    expect(parseBoardSnapshot(raw, { orgId: "o1", userId: "u2", venueDay: "2026-12-23" })).toBeNull();
  });
  it("refuses yesterday's board", () => {
    expect(parseBoardSnapshot(raw, { ...who, venueDay: "2026-12-24" })).toBeNull();
  });
  it("refuses anything malformed", () => {
    expect(parseBoardSnapshot("not json", { ...who, venueDay: "2026-12-23" })).toBeNull();
    expect(parseBoardSnapshot(null, { ...who, venueDay: "2026-12-23" })).toBeNull();
    const bad = JSON.parse(raw); bad.rooms[0].guestFlags = "VIP";
    expect(parseBoardSnapshot(JSON.stringify(bad), { ...who, venueDay: "2026-12-23" })).toBeNull();
    const old = JSON.parse(raw); old.version = 0;
    expect(parseBoardSnapshot(JSON.stringify(old), { ...who, venueDay: "2026-12-23" })).toBeNull();
  });
  it("does not keep a reference to the live rows", () => {
    const live = { ...room, guestFlags: ["VIP"] };
    const s = makeBoardSnapshot([live], who, "2026-12-23", now);
    live.guestFlags.push("LATE_CHECKOUT");
    expect(s.rooms[0].guestFlags).toEqual(["VIP"]);
  });
  it("says how old it is", () => {
    expect(snapshotAge(now.toISOString(), new Date("2026-12-23T08:00:30Z"))).toBe("less than a minute ago");
    expect(snapshotAge(now.toISOString(), new Date("2026-12-23T08:01:00Z"))).toBe("1 minute ago");
    expect(snapshotAge(now.toISOString(), new Date("2026-12-23T09:05:00Z"))).toBe("1 hour 5 min ago");
  });
});
