// ---------------------------------------------------------------------------
// INC-003: the incident log (0104, photos 0250)
// ---------------------------------------------------------------------------
// Plain reads and writes: who may see which kind, who may write, and what a
// close needs are all the database's. Nobody's name is sent: reported_by and
// closed_by come from the caller's session by trigger.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import type { IncidentKind, IncidentSeverity, IncidentStatus } from "@/engine/incidents";
import { fail } from "./_shared";

export interface Incident {
  id: string; kind: IncidentKind; severity: IncidentSeverity; status: IncidentStatus;
  occurredAt: string; summary: string; detail: string | null;
  businessUnitId: string | null; employeeId: string | null;
  guestName: string | null; guestContact: string | null; allergens: string[];
  reportedByEmail: string | null; ownerEmployeeId: string | null; actionTaken: string | null;
  closedByEmail: string | null; closedAt: string | null; withdrawnReason: string | null;
  closeRequestedByEmail: string | null;
}

const fromRow = (r: any): Incident => ({
  id: r.id, kind: r.kind, severity: r.severity, status: r.status, occurredAt: r.occurred_at,
  summary: r.summary, detail: r.detail ?? null, businessUnitId: r.business_unit_id ?? null,
  employeeId: r.employee_id ?? null, guestName: r.guest_name ?? null, guestContact: r.guest_contact ?? null,
  allergens: r.allergens ?? [], reportedByEmail: r.reported_by_email ?? null,
  ownerEmployeeId: r.owner_employee_id ?? null, actionTaken: r.action_taken ?? null,
  closedByEmail: r.closed_by_email ?? null, closedAt: r.closed_at ?? null, withdrawnReason: r.withdrawn_reason ?? null,
  closeRequestedByEmail: r.close_requested_by_email ?? null,
});

export async function fetchIncidents(): Promise<Incident[]> {
  const { data, error } = await requireSupabase().from("incidents").select("*")
    .order("occurred_at", { ascending: false }).limit(500);
  if (error) fail("fetchIncidents", error);
  return (data ?? []).map(fromRow);
}

export async function reportIncident(orgId: string, i: {
  kind: IncidentKind; severity: IncidentSeverity; occurredAt: string; summary: string; detail: string | null;
  businessUnitId: string | null; employeeId: string | null; guestName: string | null; guestContact: string | null;
  allergens: string[];
}): Promise<string> {
  const { data, error } = await requireSupabase().from("incidents").insert({
    org_id: orgId, kind: i.kind, severity: i.severity, occurred_at: i.occurredAt, summary: i.summary.trim(),
    detail: i.detail, business_unit_id: i.businessUnitId, employee_id: i.employeeId,
    guest_name: i.guestName, guest_contact: i.guestContact, allergens: i.allergens.length ? i.allergens : null,
  }).select("id").single();
  if (error) fail("reportIncident", error);
  return data!.id as string;
}

export async function updateIncident(id: string, patch: {
  severity?: IncidentSeverity; status?: IncidentStatus; ownerEmployeeId?: string | null;
  actionTaken?: string | null; withdrawnReason?: string | null;
}): Promise<void> {
  const row: Record<string, unknown> = {};
  if (patch.severity !== undefined) row.severity = patch.severity;
  if (patch.status !== undefined) row.status = patch.status;
  if (patch.ownerEmployeeId !== undefined) row.owner_employee_id = patch.ownerEmployeeId;
  if (patch.actionTaken !== undefined) row.action_taken = patch.actionTaken;
  if (patch.withdrawnReason !== undefined) row.withdrawn_reason = patch.withdrawnReason;
  const { error } = await requireSupabase().from("incidents").update(row).eq("id", id);
  if (error) fail("updateIncident", error);
}

// ── INC-004: close-out by somebody else (0251) ──────────────────────────────
// One insert per step; the database decides who may, and moves the incident.

export interface CloseDecision {
  id: string; decision: "REQUESTED" | "APPROVED" | "REJECTED";
  actorEmail: string | null; actorRole: string | null; note: string | null; occurredAt: string;
}

export async function fetchCloseDecisions(incidentId: string): Promise<CloseDecision[]> {
  const { data, error } = await requireSupabase().from("incident_close_decisions")
    .select("id, decision, actor_email, actor_role, note, occurred_at").eq("incident_id", incidentId).order("occurred_at");
  if (error) fail("fetchCloseDecisions", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, decision: r.decision, actorEmail: r.actor_email ?? null, actorRole: r.actor_role ?? null,
    note: r.note ?? null, occurredAt: r.occurred_at,
  }));
}

export async function decideIncidentClose(incidentId: string, decision: CloseDecision["decision"], note: string | null): Promise<void> {
  const { error } = await requireSupabase().from("incident_close_decisions")
    .insert({ incident_id: incidentId, decision, note });
  if (error) fail("decideIncidentClose", error);
}
