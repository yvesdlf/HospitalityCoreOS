import { describe, expect, it } from "vitest";
import { choices, filterRooms, NO_FILTER, NONE } from "./room-board-filter";

const rooms = [
  { roomNumber: "101", floor: "1", state: "DIRTY", occupancy: "DEPARTURE", attendant: "Ana" },
  { roomNumber: "102", floor: "1", state: "CLEAN", occupancy: "STAYOVER", attendant: null },
  { roomNumber: "210", floor: "2", state: "DIRTY", occupancy: "VACANT", attendant: "Budi" },
  { roomNumber: "Villa 1", floor: null, state: "INSPECTED", occupancy: "ARRIVAL", attendant: "Ana" },
];

describe("room board filters (HSK-002)", () => {
  it("filters by each field together", () => {
    expect(filterRooms(rooms, { ...NO_FILTER, floor: "1", state: "DIRTY" }).map((r) => r.roomNumber)).toEqual(["101"]);
    expect(filterRooms(rooms, { ...NO_FILTER, attendant: NONE }).map((r) => r.roomNumber)).toEqual(["102"]);
    expect(filterRooms(rooms, { ...NO_FILTER, floor: NONE }).map((r) => r.roomNumber)).toEqual(["Villa 1"]);
    expect(filterRooms(rooms, { ...NO_FILTER, search: "vil" }).map((r) => r.roomNumber)).toEqual(["Villa 1"]);
    expect(filterRooms(rooms, NO_FILTER)).toHaveLength(4);
  });
  it("offers each value with its count, numbers in order, blanks last", () => {
    expect(choices(rooms, "floor")).toEqual([{ value: "1", count: 2 }, { value: "2", count: 1 }, { value: NONE, count: 1 }]);
    expect(choices(rooms, "attendant")).toEqual([{ value: "Ana", count: 2 }, { value: "Budi", count: 1 }, { value: NONE, count: 1 }]);
  });
});
