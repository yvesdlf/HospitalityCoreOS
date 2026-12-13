// ---------------------------------------------------------------------------
// Searching and exporting the audit trail (AUD-005)
// ---------------------------------------------------------------------------
// Pure: the screen and the export both build their query bounds and their
// rows here, so what is downloaded is what was searched for.
// ---------------------------------------------------------------------------

export type AuditAction = "INSERT" | "UPDATE" | "DELETE";

export interface AuditFilter {
  table?: string;
  action?: AuditAction;
  /** Part of an email; or NONE for the edits made with no sign-in (seeds, migrations, the timer). */
  who?: string;
  /** yyyy-mm-dd, in the venue's day as the browser reads it. Both inclusive. */
  from?: string;
  to?: string;
}

export const WHO_NONE = "__none__";

/**
 * Bounds for changed_at. `to` is inclusive of the whole day, so its bound is
 * the next midnight, exclusive: "up to the 13th" written as `<= 13th 00:00`
 * would leave out everything that happened on the 13th, and the person
 * would conclude it did not happen.
 *
 * Dates the wrong way round are refused rather than swapped. A search for
 * "from the 20th to the 1st" is a typo, and quietly answering a different
 * question hides it.
 */
export function auditDateBounds(from?: string, to?: string): { gte?: string; lt?: string } {
  const day = (s: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new RangeError(`Not a date: ${s}`);
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const out: { gte?: string; lt?: string } = {};
  const f = from ? day(from) : null;
  const t = to ? day(to) : null;
  if (f && t && f > t) throw new RangeError("The start date is after the end date.");
  if (f) out.gte = f.toISOString();
  if (t) out.lt = new Date(t.getFullYear(), t.getMonth(), t.getDate() + 1).toISOString();
  return out;
}

/** `%` and `_` typed into the person box are letters, not wildcards. */
export function likePattern(text: string): string {
  return `%${text.trim().replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

/*
 * A cell beginning with = + - @ (or a tab or carriage return) is read by
 * Excel and Sheets as a formula. The audit trail repeats what people typed
 * (a supplier's name, a note), so a value somebody entered as
 * =HYPERLINK("http://…") would run on the auditor's machine. OWASP's advice:
 * prefix a quote, which makes the cell text. Values here are a record, not
 * figures to calculate with, so a quoted "-0.5" costs nothing.
 */
export function neutraliseFormula(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export interface AuditRow {
  changedAt: string;
  tableName: string;
  recordId: string;
  action: AuditAction;
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  valuesWithheld: boolean;
  changedByEmail: string | null;
}

export const AUDIT_CSV_HEADERS = [
  "When (UTC)", "Record type", "Record id", "Action", "Field", "From", "To", "Who",
];

const ACTION_WORD: Record<AuditAction, string> = { INSERT: "Created", UPDATE: "Changed", DELETE: "Deleted" };

/**
 * One CSV row per edit. Two blanks that mean different things are spelled
 * out, because a blank in an audit export gets read as "empty":
 *   - a withheld value (a bank account, 0126) says it is not recorded;
 *   - an edit with no sign-in says so, rather than leaving "Who" empty.
 * A value that really was empty stays empty.
 */
export function auditCsvRows(
  rows: AuditRow[], label: (table: string) => string, fieldLabel: (table: string, field: string) => string,
): string[][] {
  return rows.map((r) => {
    const withheld = r.action === "UPDATE" && r.valuesWithheld;
    const value = (v: string | null) => (withheld ? "(not recorded)" : (v ?? ""));
    // Every cell, not only the values: an email's local part may begin with
    // + - or =, and a field label or a record id is no safer by assumption.
    return [
      r.changedAt,
      label(r.tableName),
      r.recordId,
      ACTION_WORD[r.action],
      r.fieldName ? fieldLabel(r.tableName, r.fieldName) : "",
      r.action === "UPDATE" ? value(r.oldValue) : "",
      r.action === "UPDATE" ? value(r.newValue) : "",
      r.changedByEmail ?? "(no sign-in recorded)",
    ].map(neutraliseFormula);
  });
}
