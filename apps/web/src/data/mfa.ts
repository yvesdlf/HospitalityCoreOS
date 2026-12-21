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
  const usedPasskey = (aal.currentAuthenticationMethods ?? []).some((m) => (typeof m === "string" ? m : m.method) === "passkey");
  if (!orgId) return decideMfaState(aal.currentLevel, aal.nextLevel, null, { usedPasskey });
  // The demo venue (is_demo, 0153) is exempt from the first-sign-in ask:
  // it is shared invented data that tests and demonstrations sign into, and
  // its deadline still applies in the database like any venue's.
  const { data: venue } = await db.from("organizations").select("is_demo").eq("id", orgId).maybeSingle();
  const ctx = { usedPasskey, member: !(venue as { is_demo?: boolean } | null)?.is_demo };
  // Asked every time: an aal2 session's code may be past the thirty-day
  // cycle, and only the database knows whether a passkey counts.
  const { data, error: e2 } = await db.rpc("my_mfa_requirement", { p_org: orgId });
  if (e2) fail("mfaState", e2);
  const row = Array.isArray(data) ? data[0] : data;
  return decideMfaState(aal.currentLevel, aal.nextLevel, row ? Boolean(row.pending) : null, ctx);
}

// ---------------------------------------------------------------------------
// Face or fingerprint (passkeys, IAM-010)
// ---------------------------------------------------------------------------

export interface Passkey { id: string; name: string; createdAt: string; lastUsedAt: string | null; trusted: boolean }

export const passkeysSupported = () => typeof window !== "undefined" && "PublicKeyCredential" in window;

export async function listPasskeys(): Promise<Passkey[]> {
  const db = requireSupabase();
  const { data, error } = await db.auth.passkey.list();
  if (error) throw new Error(error.message);
  const { data: trusted } = await db.from("trusted_passkeys").select("passkey_id");
  const ok = new Set(((trusted ?? []) as { passkey_id: string }[]).map((t) => t.passkey_id));
  return (data ?? []).map((p: any) => ({
    id: p.id, name: p.friendly_name || "Passkey", createdAt: p.created_at, lastUsedAt: p.last_used_at ?? null, trusted: ok.has(p.id),
  }));
}

/**
 * Registers this device's face, fingerprint or PIN, then vouches for it.
 * The vouching is what makes it count (0278), and the database only takes
 * it from a session that has just had the code, so this is offered there.
 */
export async function addPasskey(): Promise<void> {
  const db = requireSupabase();
  const { data, error } = await db.auth.registerPasskey();
  if (error) throw new Error(error.message);
  const { error: e2 } = await db.rpc("trust_passkey", { p_passkey: data.id });
  if (e2) {
    // A passkey nobody vouched for stops every passkey counting; take it
    // back off rather than leave the person worse off than before.
    await db.auth.passkey.delete({ passkeyId: data.id });
    throw new Error(e2.message);
  }
}

export async function removePasskey(passkeyId: string): Promise<void> {
  const { error } = await requireSupabase().auth.passkey.delete({ passkeyId });
  if (error) throw new Error(error.message);
}

export async function fetchMfaRequirement(orgId: string): Promise<{ required: boolean; requiredFrom: string; pending: boolean } | null> {
  const { data, error } = await requireSupabase().rpc("my_mfa_requirement", { p_org: orgId });
  if (error) fail("fetchMfaRequirement", error);
  const row = Array.isArray(data) ? data[0] : data;
  return row ? { required: row.required, requiredFrom: row.required_from, pending: row.pending } : null;
}
