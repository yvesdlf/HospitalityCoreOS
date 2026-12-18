// ---------------------------------------------------------------------------
// PPL-006: the week's timesheets, signed off one person at a time
// ---------------------------------------------------------------------------
// Approving locks the week in the database (0257): no punch or correction
// can then change the hours payroll reads until the week is reopened. No
// week is locked for good (yves's standing rule): the executive chef, or
// the head of the person's department, reopens it with a reason, and the
// reopening is stamped. Nobody signs or reopens their own. The database
// decides all of this; its message is shown as written.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusChip } from "@/components/shared/status-chip";
import { PermissionGate } from "@/components/shared/permission-gate";
import { approveTimesheet, fetchPendingCorrectionPeople, fetchTimesheetApprovals, revokeTimesheet } from "@/data/people";
import type { AttendanceRecord, Shift } from "@/engine/scheduling";
import { timesheetWeek, type TimesheetApproval } from "@/engine/timesheets";
import { useAuthStore } from "@/stores/auth-store";

const h = (n: number) => n.toFixed(2);

export function TimesheetsCard({ weekStart, shifts, attendance, people, refreshKey }: {
  weekStart: string; shifts: Shift[]; attendance: AttendanceRecord[];
  people: { id: string; name: string }[]; refreshKey?: unknown;
}) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [approvals, setApprovals] = useState<TimesheetApproval[]>([]);
  const [pending, setPending] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const from = `${weekStart}T00:00:00Z`;
    const to = new Date(Date.parse(from) + 7 * 86_400_000).toISOString();
    const [a, p] = await Promise.all([
      fetchTimesheetApprovals(weekStart).catch(() => []),
      fetchPendingCorrectionPeople(from, to).catch(() => new Set<string>()),
    ]);
    setApprovals(a); setPending(p);
  }, [weekStart]);
  useEffect(() => { void load(); }, [load, refreshKey]);

  const rows = useMemo(() => timesheetWeek(people, shifts, attendance, approvals, weekStart, pending),
    [people, shifts, attendance, approvals, weekStart, pending]);

  async function act(employeeId: string, what: "approve" | "revoke") {
    if (!orgId) return;
    let reason = "";
    if (what === "revoke") {
      reason = window.prompt("Why is this week being reopened? Reopening needs the executive chef or the head of the department.")?.trim() ?? "";
      if (!reason) return;
    }
    setBusy(employeeId);
    try {
      if (what === "approve") await approveTimesheet(orgId, employeeId, weekStart);
      else await revokeTimesheet(employeeId, weekStart, reason);
      toast.success(what === "approve" ? "Week approved and locked" : "Approval revoked; the week can be changed");
      await load();
    } catch (e) {
      toast.error(what === "approve" ? "Not approved" : "Not revoked", { description: (e as Error).message });
    } finally { setBusy(null); }
  }

  return (
    <Card data-testid="timesheets">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Timesheets, week of {new Date(`${weekStart}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "long" })}</CardTitle>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nobody was rostered or clocked in this week.</p> : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Person</TableHead>
                <TableHead className="text-right">Rostered</TableHead>
                <TableHead className="text-right">Worked</TableHead>
                <TableHead className="text-right">Difference</TableHead>
                <TableHead>Sign-off</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.employeeId} data-testid="timesheet-row">
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell className="text-right tabular-nums">{h(r.rostered)}</TableCell>
                  <TableCell className="text-right tabular-nums">{h(r.worked)}{r.open > 0 && <span className="ml-1 text-xs text-status-warning">+{r.open} open</span>}</TableCell>
                  <TableCell className={`text-right tabular-nums ${Math.abs(r.variance) >= 0.25 ? "font-medium" : "text-muted-foreground"}`}>{r.variance > 0 ? "+" : ""}{h(r.variance)}</TableCell>
                  <TableCell>
                    {r.approval ? (
                      <span className="flex flex-wrap items-center gap-2">
                        <StatusChip tone="success">approved</StatusChip>
                        <span className="text-xs text-muted-foreground">{r.approval.approvedByEmail}, {h(r.approval.hours ?? 0)} h</span>
                        {r.changedSinceApproval && <StatusChip tone="warning">hours differ</StatusChip>}
                        <PermissionGate><Button size="sm" variant="ghost" disabled={busy === r.employeeId} onClick={() => void act(r.employeeId, "revoke")}>Reopen</Button></PermissionGate>
                      </span>
                    ) : r.blocked ? (
                      <span className="text-xs text-status-warning">{r.blocked}</span>
                    ) : (
                      <PermissionGate><Button size="sm" variant="outline" disabled={busy === r.employeeId} onClick={() => void act(r.employeeId, "approve")}>Approve week</Button></PermissionGate>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
