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

export function decideMfaState(current: string | null, next: string | null, pending: boolean | null): MfaState {
  // An aal2 session whose code is more than thirty days old (0204's cycle):
  // the database says pending, and the answer is the code again, not a new app.
  if (current === "aal2" && pending === true) return "challenge";
  if (current === "aal2") return "ok";
  if (next === "aal2") return "challenge";
  return pending ? "enrol" : "ok";
}
