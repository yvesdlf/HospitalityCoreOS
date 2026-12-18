import { describe, expect, it } from "vitest";
import { timesheetWeek } from "./timesheets";
import type { AttendanceRecord, Shift } from "./scheduling";

const shift = (employeeId: string, day: number, start: number, end: number, status: Shift["status"] = "PUBLISHED"): Shift => ({
  id: `${employeeId}${day}`, employeeId, businessUnitId: null, jobRoleId: null, breakMinutes: 30, status,
  startsAt: `2026-12-${String(7 + day).padStart(2, "0")}T${String(start).padStart(2, "0")}:00:00Z`,
  endsAt: `2026-12-${String(7 + day).padStart(2, "0")}T${String(end).padStart(2, "0")}:00:00Z`,
});
const worked = (employeeId: string, hours: number | null): AttendanceRecord => ({
  employeeId, shiftId: null, effectiveIn: "2026-12-07T09:00:00Z", effectiveOut: hours === null ? null : "2026-12-07T18:00:00Z", hours, corrected: false,
});
const people = [{ id: "a", name: "Ana" }, { id: "b", name: "Ben" }, { id: "c", name: "Cal" }];
const week = "2026-12-07";

describe("a week's timesheet", () => {
  it("sets rostered against worked, leaving out cancelled shifts and people with nothing", () => {
    const rows = timesheetWeek(people, [shift("a", 0, 9, 17), shift("a", 1, 9, 17), shift("a", 2, 9, 17, "CANCELLED")], [worked("a", 8), worked("a", 7)], [], week);
    expect(rows.map((r) => [r.name, r.rostered, r.worked, r.variance])).toEqual([["Ana", 15, 15, 0]]);
  });
  it("cannot be approved while a punch is open, which is counted as open and not as zero hours", () => {
    const [r] = timesheetWeek(people, [], [worked("b", 6), worked("b", null)], [], week);
    expect([r.worked, r.open, r.blocked]).toEqual([6, 1, "1 punch is still open"]);
  });
  it("cannot be approved while a correction waits", () => {
    const [r] = timesheetWeek(people, [], [worked("c", 4)], [], week, new Set(["c"]));
    expect(r.blocked).toBe("a correction is waiting for a decision");
  });
  it("shows the live approval, and says when the hours have moved since", () => {
    const approvals = [
      { employeeId: "a", weekStart: week, hours: 8, approvedByEmail: "gm@x", approvedAt: "t", revokedAt: null },
      { employeeId: "b", weekStart: week, hours: 4, approvedByEmail: "gm@x", approvedAt: "t", revokedAt: "t2" },
    ];
    const rows = timesheetWeek(people, [], [worked("a", 8.5), worked("b", 4)], approvals, week);
    expect(rows.find((r) => r.name === "Ana")).toMatchObject({ changedSinceApproval: true });
    expect(rows.find((r) => r.name === "Ben")!.approval).toBeNull();
  });
});
