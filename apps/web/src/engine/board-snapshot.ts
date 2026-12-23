// ---------------------------------------------------------------------------
// The room board as it was last read, for when the connection drops (HSK-002)
// ---------------------------------------------------------------------------
// Pure, like allergen-snapshot.ts, which this follows. An attendant on the
// fourth floor loses the wifi more often than a chef in a kitchen: the board
// they last saw is still the best answer to "which rooms are mine", as long
// as it says how old it is and nobody mistakes it for live.
//
// Read only. A change made offline is not queued: a room marked clean from a
// stale board could be handed to a guest before anybody inspected it, which
// is the one mistake the board exists to prevent. The banner says so.
// ---------------------------------------------------------------------------

export const BOARD_SNAPSHOT_VERSION = 1;

/** The board fields an attendant needs to find and read their rooms. */
export interface SnapshotRoom {
  roomId: string; roomNumber: string; floor: string | null;
  state: string; occupancy: string; outOfOrder: boolean; guestFlags: string[];
  taskKind: string | null; taskStatus: string | null; attendant: string | null;
  roomTypeName: string | null; jobsBlocking: number;
}

export interface BoardSnapshot {
  version: number;
  orgId: string;
  userId: string;
  /** The venue's day the board was read on: yesterday's board is not today's. */
  venueDay: string;
  takenAt: string;
  rooms: SnapshotRoom[];
}

export function makeBoardSnapshot(
  rooms: SnapshotRoom[],
  who: { orgId: string; userId: string },
  venueDay: string,
  now: Date,
): BoardSnapshot {
  return {
    version: BOARD_SNAPSHOT_VERSION, orgId: who.orgId, userId: who.userId, venueDay,
    takenAt: now.toISOString(),
    rooms: rooms.map((r) => ({
      roomId: r.roomId, roomNumber: r.roomNumber, floor: r.floor, state: r.state,
      occupancy: r.occupancy, outOfOrder: r.outOfOrder, guestFlags: [...r.guestFlags],
      taskKind: r.taskKind, taskStatus: r.taskStatus, attendant: r.attendant,
      roomTypeName: r.roomTypeName, jobsBlocking: r.jobsBlocking,
    })),
  };
}

/**
 * Read a stored board back. Another venue's, another person's, a malformed
 * one, or one from a previous day is no board: a shared tablet must never
 * show one venue's rooms to another's staff, and yesterday's sheet sends an
 * attendant to rooms that were finished last night.
 */
export function parseBoardSnapshot(
  raw: string | null,
  expect: { orgId: string; userId: string; venueDay: string },
): BoardSnapshot | null {
  if (!raw) return null;
  let v: unknown;
  try { v = JSON.parse(raw); } catch { return null; }
  const s = v as Partial<BoardSnapshot>;
  if (
    s?.version !== BOARD_SNAPSHOT_VERSION || s.orgId !== expect.orgId || s.userId !== expect.userId ||
    s.venueDay !== expect.venueDay || typeof s.takenAt !== "string" || Number.isNaN(Date.parse(s.takenAt)) ||
    !Array.isArray(s.rooms)
  ) return null;
  const ok = s.rooms.every((r) =>
    typeof r?.roomId === "string" && typeof r.roomNumber === "string" && typeof r.state === "string" &&
    typeof r.occupancy === "string" && typeof r.outOfOrder === "boolean" && Array.isArray(r.guestFlags) &&
    typeof r.jobsBlocking === "number");
  return ok ? (s as BoardSnapshot) : null;
}

/** "12 minutes ago", for the banner. Never "just now" past a minute: the age is the point. */
export function snapshotAge(takenAt: string, now: Date): string {
  const mins = Math.max(0, Math.floor((now.getTime() - Date.parse(takenAt)) / 60_000));
  if (mins < 1) return "less than a minute ago";
  if (mins < 60) return `${mins} minute${mins === 1 ? "" : "s"} ago`;
  const h = Math.floor(mins / 60);
  return `${h} hour${h === 1 ? "" : "s"} ${mins % 60} min ago`;
}
