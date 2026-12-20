/**
 * What the app asks of somebody before it opens (IAM-009). Pure, so the
 * order of the questions is tested rather than trusted: a person who has an
 * authenticator app is always asked for its code first, whatever their
 * venue requires, because otherwise an owner with a factor and an expired
 * deadline would be sent to add a second one instead of using the first.
 *
 *   current/next: Supabase Auth's assurance levels for this session.
 *   pending:      the venue requires it of them and this session lacks it,
 *                 or took it more than thirty days ago (my_mfa_requirement),
 *                 or null when not yet asked.
 */
export type MfaState = "ok" | "challenge" | "enrol";

export interface MfaContext {
  /** The session signed in with a passkey (amr 'passkey'; Supabase issues it as aal1). */
  usedPasskey?: boolean;
  /**
   * The person belongs to a venue. Since yves's 2026-12-20 ask every member
   * sets up the second step at their first sign-in, whatever the venue's
   * deadline; the database holds them to it from the deadline (0278).
   */
  member?: boolean;
}

export function decideMfaState(current: string | null, next: string | null, pending: boolean | null, ctx: MfaContext = {}): MfaState {
  // A passkey stands in for the code only where the database agrees it does
  // (0278: vouched for from a session that had the code). It answers that in
  // `pending`, so a passkey the database does not count meets the code.
  if (ctx.usedPasskey && current !== "aal2" && pending !== true) return "ok";
  if (current === "aal2" && pending === true) return "challenge";
  if (current === "aal2") return "ok";
  if (next === "aal2") return "challenge";
  return pending || ctx.member ? "enrol" : "ok";
}
