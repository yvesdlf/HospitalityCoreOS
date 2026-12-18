// ---------------------------------------------------------------------------
// Two-step sign-in (IAM-009)
// ---------------------------------------------------------------------------
// Supabase Auth holds the factors and checks the codes; the session token
// then says `aal2`. Whether an owner or admin must have it, and what they may
// do without it, is the database's (0204). This file asks, and never decides.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import { decideMfaState, type MfaState } from "@/engine/mfa";

export type { MfaState };

export interface Factor { id: string; friendlyName: string | null; status: "verified" | "unverified"; createdAt: string }

export async function listFactors(): Promise<Factor[]> {
  const { data, error } = await requireSupabase().auth.mfa.listFactors();
  if (error) throw new Error(error.message);
  return (data?.all ?? []).filter((f) => f.factor_type === "totp").map((f) => ({
    id: f.id, friendlyName: f.friendly_name ?? null, status: f.status as Factor["status"], createdAt: f.created_at,
  }));
}

/** Starts adding an authenticator app. The QR code is an SVG data URL from Supabase Auth; the secret is for typing in by hand. */
export async function startEnrolment(name: string): Promise<{ factorId: string; qrCode: string; secret: string }> {
  const db = requireSupabase();
  // A half-finished enrolment from an earlier attempt blocks a new one with the same name.
  for (const f of await listFactors()) if (f.status === "unverified") await db.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await db.auth.mfa.enroll({ factorType: "totp", friendlyName: name });
  if (error) throw new Error(error.message);
  return { factorId: data.id, qrCode: data.totp.qr_code, secret: data.totp.secret };
}

/** Checks a code from the app. Finishes an enrolment, or raises this session to the second step. */
export async function verifyCode(factorId: string, code: string): Promise<void> {
  const { error } = await requireSupabase().auth.mfa.challengeAndVerify({ factorId, code: code.replace(/\s/g, "") });
  if (error) throw new Error(error.message === "Invalid TOTP code entered" ? "That code is not right, or has expired. Try the one showing now." : error.message);
}

export async function removeFactor(factorId: string): Promise<void> {
  const { error } = await requireSupabase().auth.mfa.unenroll({ factorId });
  if (error) throw new Error(error.message);
}

/**
 * What the app must ask of this person before it opens.
 *   challenge: they have an authenticator app and this session has not used it.
 *   enrol:     the venue requires it of them (owner or admin, deadline passed) and they have none.
 */
export async function mfaState(orgId: string | null): Promise<MfaState> {
  const db = requireSupabase();
  const { data: aal, error } = await db.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw new Error(error.message);
  const first = decideMfaState(aal.currentLevel, aal.nextLevel, null);
  // An aal2 session is asked too: its code may be past the thirty-day cycle.
  if (first !== "ok" || !orgId) return first;
  const { data, error: e2 } = await db.rpc("my_mfa_requirement", { p_org: orgId });
  if (e2) fail("mfaState", e2);
  const row = Array.isArray(data) ? data[0] : data;
  return decideMfaState(aal.currentLevel, aal.nextLevel, Boolean(row?.pending));
}

export async function fetchMfaRequirement(orgId: string): Promise<{ required: boolean; requiredFrom: string; pending: boolean } | null> {
  const { data, error } = await requireSupabase().rpc("my_mfa_requirement", { p_org: orgId });
  if (error) fail("fetchMfaRequirement", error);
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { required: row.required, requiredFrom: row.required_from, pending: row.pending } : null;
}
