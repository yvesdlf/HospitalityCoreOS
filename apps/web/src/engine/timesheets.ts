// ---------------------------------------------------------------------------
// PPL-006: a person's week, rostered against worked, before it is signed
// ---------------------------------------------------------------------------
// The approval itself, and the lock that follows it, live in the database
// (0257). This is the reading a manager signs off: hours rostered, hours
// worked, the difference, and anything that stops the week being approved
// (a punch still open, a correction not yet decided).
//
// Hours, not money: plain numbers, rounded only for display. An open punch
// has no hours yet and is counted as open rather than as zero (as
// payroll_lines treats it).
// ---------------------------------------------------------------------------

import { shiftHours, type AttendanceRecord, type Shift } from "./scheduling";

export interface TimesheetApproval { employeeId: string; weekStart: string; hours: number | null; approvedByEmail: string | null; approvedAt: string; revokedAt: string | null }

export interface TimesheetRow {
  employeeId: string; name: string;
  rostered: number; worked: number; variance: number;
  open: number;
  approval: TimesheetApproval | null;
  /** Why it cannot be approved yet, if it cannot. */
  blocked: string | null;
  /** Hours worked now differ from the hours as approved. */
  changedSinceApproval: boolean;
}

export function timesheetWeek(
  people: { id: string; name: string; userId?: string | null }[],
  shifts: Shift[], attendance: AttendanceRecord[], approvals: TimesheetApproval[],
  weekStart: string, pendingCorrections: Set<string> = new Set(),
): TimesheetRow[] {
  const live = approvals.filter((a) => a.weekStart === weekStart && a.revokedAt === null);
  return people
    .map((p) => {
      const rostered = shifts.filter((s) => s.employeeId === p.id && s.status !== "CANCELLED").reduce((h, s) => h + shiftHours(s), 0);
      const mine = attendance.filter((a) => a.employeeId === p.id);
      const worked = mine.reduce((h, a) => h + (a.hours ?? 0), 0);
      const open = mine.filter((a) => a.effectiveOut === null).length;
      const approval = live.find((a) => a.employeeId === p.id) ?? null;
      const blocked = open > 0 ? `${open} punch${open === 1 ? " is" : "es are"} still open`
        : pendingCorrections.has(p.id) ? "a correction is waiting for a decision" : null;
      return {
        employeeId: p.id, name: p.name, rostered, worked, variance: worked - rostered, open, approval, blocked,
        changedSinceApproval: approval !== null && approval.hours !== null && Math.abs(approval.hours - worked) >= 0.005,
      };
    })
    .filter((r) => r.rostered > 0 || r.worked > 0 || r.open > 0 || r.approval)
    .sort((a, b) => a.name.localeCompare(b.name));
}
