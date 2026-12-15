// ---------------------------------------------------------------------------
// INC-003: the incident log's words and its close-out rule
// ---------------------------------------------------------------------------
// The rule itself is the database's (0104: no close without an action and an
// owner; an allergen incident names its allergen). This says the same thing
// before the save, so the form can show what is missing instead of a refusal.
// ---------------------------------------------------------------------------

export type IncidentKind = "GUEST_COMPLAINT" | "ALLERGEN" | "INJURY" | "NEAR_MISS" | "ILLNESS" | "SECURITY" | "PROPERTY" | "OTHER";
export type IncidentSeverity = "LOW" | "MODERATE" | "SERIOUS" | "CRITICAL";
export type IncidentStatus = "OPEN" | "INVESTIGATING" | "ACTIONED" | "CLOSED" | "WITHDRAWN";

export const KIND_LABEL: Record<IncidentKind, string> = {
  GUEST_COMPLAINT: "Guest complaint", ALLERGEN: "Allergen", INJURY: "Injury", NEAR_MISS: "Near miss",
  ILLNESS: "Illness", SECURITY: "Security", PROPERTY: "Property damage", OTHER: "Other",
};
export const SEVERITY_LABEL: Record<IncidentSeverity, string> = {
  LOW: "Low", MODERATE: "Moderate", SERIOUS: "Serious", CRITICAL: "Critical",
};
export const STATUS_LABEL: Record<IncidentStatus, string> = {
  OPEN: "Open", INVESTIGATING: "Investigating", ACTIONED: "Actioned", CLOSED: "Closed", WITHDRAWN: "Withdrawn",
};

/** Injury and illness are health data (GDPR Art 9) and read as People, not Hygiene (0104). */
export const isHealthKind = (k: IncidentKind) => k === "INJURY" || k === "ILLNESS";

/** Serious and critical tell the administrators at once (0104's announce trigger). */
export const tellsAdministrators = (s: IncidentSeverity) => s === "SERIOUS" || s === "CRITICAL";

export interface IncidentDraft {
  kind: IncidentKind;
  summary: string;
  allergens: string[];
}

export function reportProblems(d: IncidentDraft): string[] {
  const out: string[] = [];
  if (d.summary.trim() === "") out.push("Say in a line what happened.");
  if (d.kind === "ALLERGEN" && d.allergens.length === 0) out.push("An allergen incident has to say which allergen.");
  return out;
}

export function closeOutProblems(i: { actionTaken: string | null; ownerEmployeeId: string | null }): string[] {
  const out: string[] = [];
  if (!i.ownerEmployeeId) out.push("Name who owns the follow-up.");
  if (!i.actionTaken || i.actionTaken.trim() === "") out.push("Say what was done.");
  return out;
}

/**
 * The plain status moves offered from each status. Closing is not one of
 * them: since 0251 a close is asked for (which makes it ACTIONED) and
 * decided by somebody else, and an edit to CLOSED is refused.
 */
export function nextStatuses(s: IncidentStatus): IncidentStatus[] {
  switch (s) {
    case "OPEN": return ["INVESTIGATING", "WITHDRAWN"];
    case "INVESTIGATING": return ["WITHDRAWN"];
    case "ACTIONED":
    case "CLOSED":
    case "WITHDRAWN": return [];
  }
}

/** Who may decide a close that has been asked for (0251): not the asker, not the owner. */
export function mayDecideClose(i: { status: IncidentStatus; closeRequestedByEmail: string | null; ownerUserId: string | null },
                               me: { email: string | null; userId: string | null }): boolean {
  if (i.status !== "ACTIONED") return false;
  if (me.email && i.closeRequestedByEmail && me.email.toLowerCase() === i.closeRequestedByEmail.toLowerCase()) return false;
  if (me.userId && i.ownerUserId && me.userId === i.ownerUserId) return false;
  return true;
}
