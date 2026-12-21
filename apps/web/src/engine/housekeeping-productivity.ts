// HSK-005: the venue's rooms per attendant hour, from the per-attendant rows.
// The venue figure is total rooms over total rostered hours, not the average
// of each attendant's rate: averaging rates would give a part-timer's one
// quick room the same weight as a full-timer's week.
import Decimal from "decimal.js";

export interface ProductivityLike { roomsFinished: number; minutesRostered: number }

export function venueRoomsPerHour(rows: ProductivityLike[]): { rate: string | null; rooms: number; hours: string; unrostered: number } {
  const rostered = rows.filter((r) => r.minutesRostered > 0);
  const rooms = rostered.reduce((n, r) => n + r.roomsFinished, 0);
  const minutes = rostered.reduce((n, r) => n + r.minutesRostered, 0);
  const hours = new Decimal(minutes).div(60);
  return {
    rate: minutes > 0 ? new Decimal(rooms).div(hours).toFixed(2) : null,
    rooms, hours: hours.toFixed(1),
    // Rooms finished by people with no rota in the period are left out of the
    // rate, and counted here so the screen can say so.
    unrostered: rows.filter((r) => r.minutesRostered === 0).reduce((n, r) => n + r.roomsFinished, 0),
  };
}
