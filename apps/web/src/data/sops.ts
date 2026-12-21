// ---------------------------------------------------------------------------
// DOC-003: the SOP library (0280)
// ---------------------------------------------------------------------------
// Who may read, write, approve and issue is the database's. This file asks.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { currentOrgId, fail } from "./_shared";

export type SopStatus = "DRAFT" | "PENDING" | "APPROVED" | "SUPERSEDED";

export interface SopVersion {
  id: string; sopId: string; versionNo: number; body: string; status: SopStatus;
  authorEmail: string | null; lastEditedByEmail: string | null; submittedByEmail: string | null; submittedAt: string | null; decidedByEmail: string | null;
  decidedAt: string | null; decisionNote: string | null; approvedAt: string | null;
  issuedToStaff: boolean; acknowledgedByMe: boolean; acknowledgements: number;
}

export interface Sop {
  id: string; sectionCode: string; code: string; title: string; critical: boolean;
  retiredAt: string | null; versions: SopVersion[];
}

export async function fetchSops(myUserId: string | null): Promise<Sop[]> {
  const db = requireSupabase();
  const { data, error } = await db.from("sops")
    .select("*, sop_versions(*, sop_acknowledgements(user_id))")
    .order("code");
  if (error) fail("fetchSops", error);
  return ((data ?? []) as any[]).map((s) => ({
    id: s.id, sectionCode: s.section_code, code: s.code, title: s.title, critical: s.critical, retiredAt: s.retired_at ?? null,
    versions: ((s.sop_versions ?? []) as any[]).sort((a, b) => b.version_no - a.version_no).map((v) => ({
      id: v.id, sopId: v.sop_id, versionNo: v.version_no, body: v.body, status: v.status,
      authorEmail: v.author_email ?? null, lastEditedByEmail: v.last_edited_by_email ?? null,
      submittedByEmail: v.submitted_by_email ?? null, submittedAt: v.submitted_at ?? null, decidedByEmail: v.decided_by_email ?? null,
      decidedAt: v.decided_at ?? null, decisionNote: v.decision_note ?? null, approvedAt: v.approved_at ?? null,
      issuedToStaff: v.staff_document_id != null,
      acknowledgedByMe: ((v.sop_acknowledgements ?? []) as any[]).some((a) => a.user_id === myUserId),
      acknowledgements: (v.sop_acknowledgements ?? []).length,
    })),
  }));
}

export async function createSop(input: { sectionCode: string; code: string; title: string; critical: boolean; body: string }): Promise<void> {
  const db = requireSupabase();
  const orgId = await currentOrgId();
  const { data, error } = await db.from("sops").insert({
    org_id: orgId, section_code: input.sectionCode, code: input.code.trim(), title: input.title.trim(), critical: input.critical,
  }).select("id").single();
  if (error) fail("createSop", error);
  const { error: e2 } = await db.from("sop_versions").insert({ sop_id: data.id, body: input.body });
  if (e2) fail("createSop version", e2);
}

export async function startSopVersion(sopId: string, body: string): Promise<void> {
  const { error } = await requireSupabase().from("sop_versions").insert({ sop_id: sopId, body });
  if (error) fail("startSopVersion", error);
}

export async function saveSopDraft(versionId: string, body: string): Promise<void> {
  const { data, error } = await requireSupabase().from("sop_versions").update({ body }).eq("id", versionId).select("id");
  if (error) fail("saveSopDraft", error);
  if (!data?.length) throw new Error("Not saved: only a draft can be edited, by someone who can edit this section.");
}

const rpc = async (fn: string, args: Record<string, unknown>) => {
  const { data, error } = await requireSupabase().rpc(fn, args);
  if (error) throw new Error(error.message);
  return data;
};
export const submitSopVersion = (id: string) => rpc("submit_sop_version", { p_version: id });
export const decideSopVersion = (id: string, approve: boolean, note?: string) =>
  rpc("decide_sop_version", { p_version: id, p_approve: approve, p_note: note ?? null });
export const issueSopToStaff = (id: string) => rpc("issue_sop_to_staff", { p_version: id });

export async function acknowledgeSop(versionId: string): Promise<void> {
  const { error } = await requireSupabase().from("sop_acknowledgements").insert({ version_id: versionId });
  if (error) fail("acknowledgeSop", error);
}
