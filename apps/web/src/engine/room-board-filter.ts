// HSK-002: filters on the room board. Pure, so the counts shown on each
// choice and the rows shown cannot disagree.
export interface RoomLike { roomNumber: string; floor: string | null; state: string; occupancy: string; attendant: string | null }
export interface RoomFilter { floor: string; state: string; occupancy: string; attendant: string; search: string }

export const NO_FILTER: RoomFilter = { floor: "", state: "", occupancy: "", attendant: "", search: "" };
/** The value an unassigned room or a room with no floor filters under. */
export const NONE = "__none__";

export function filterRooms<T extends RoomLike>(rooms: T[], f: RoomFilter): T[] {
  const q = f.search.trim().toLowerCase();
  return rooms.filter((r) =>
    (!f.floor || (f.floor === NONE ? r.floor === null : r.floor === f.floor))
    && (!f.state || r.state === f.state)
    && (!f.occupancy || r.occupancy === f.occupancy)
    && (!f.attendant || (f.attendant === NONE ? r.attendant === null : r.attendant === f.attendant))
    && (!q || r.roomNumber.toLowerCase().includes(q)));
}

/** Each distinct value with how many rooms have it, sorted; blanks last as NONE. */
export function choices<T extends RoomLike>(rooms: T[], key: "floor" | "state" | "occupancy" | "attendant"): { value: string; count: number }[] {
  const m = new Map<string, number>();
  for (const r of rooms) { const v = r[key] ?? NONE; m.set(v, (m.get(v) ?? 0) + 1); }
  return [...m.entries()].map(([value, count]) => ({ value, count }))
    .sort((a, b) => (a.value === NONE ? 1 : 0) - (b.value === NONE ? 1 : 0) || a.value.localeCompare(b.value, undefined, { numeric: true }));
}
