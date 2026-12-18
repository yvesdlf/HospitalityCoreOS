// ---------------------------------------------------------------------------
// Whether a supplier's document still holds (SUP-001)
// ---------------------------------------------------------------------------
// Dates are calendar dates in the venue's day, compared as text, so a
// certificate that expires today is still valid today. No expiry is not "valid
// forever": it is unknown, and said so, because a missing date on a HACCP
// certificate is the thing an inspector asks about.
// ---------------------------------------------------------------------------

export type DocumentState = "VALID" | "EXPIRING" | "EXPIRED" | "NO_EXPIRY";

export function documentState(expiresOn: string | null, today: string, warnDays = 30): DocumentState {
  if (!expiresOn) return "NO_EXPIRY";
  if (expiresOn < today) return "EXPIRED";
  const [y, m, d] = today.split("-").map(Number);
  const warn = new Date(Date.UTC(y, m - 1, d + warnDays)).toISOString().slice(0, 10);
  return expiresOn <= warn ? "EXPIRING" : "VALID";
}
