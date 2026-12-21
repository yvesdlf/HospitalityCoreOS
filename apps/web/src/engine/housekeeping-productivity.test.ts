import { describe, expect, it } from "vitest";
import { venueRoomsPerHour } from "./housekeeping-productivity";

describe("rooms per attendant hour (HSK-005)", () => {
  it("is total rooms over total rostered hours, not an average of rates", () => {
    // 1 room in 1 hour (rate 1) and 30 rooms in 40 hours (0.75): 31 / 41.
    expect(venueRoomsPerHour([{ roomsFinished: 1, minutesRostered: 60 }, { roomsFinished: 30, minutesRostered: 2400 }]))
      .toEqual({ rate: "0.76", rooms: 31, hours: "41.0", unrostered: 0 });
  });
  it("leaves unrostered rooms out of the rate and counts them separately", () => {
    expect(venueRoomsPerHour([{ roomsFinished: 3, minutesRostered: 480 }, { roomsFinished: 2, minutesRostered: 0 }]))
      .toEqual({ rate: "0.38", rooms: 3, hours: "8.0", unrostered: 2 });
  });
  it("gives no rate with no rostered time", () => {
    expect(venueRoomsPerHour([{ roomsFinished: 2, minutesRostered: 0 }]).rate).toBeNull();
    expect(venueRoomsPerHour([]).rate).toBeNull();
  });
});
