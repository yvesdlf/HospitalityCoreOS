// ---------------------------------------------------------------------------
// Who typed this number, and when
// ---------------------------------------------------------------------------
// Reads `field_changes` (0126). Nothing here decides who may see what: the
// table's policy does, under WRITE on the section that guards writes to the
// audited table, so a reader without it gets an empty list rather than a
// refusal. That is the right shape for a panel — "no history" and "not your
// business" look the same to somebody who has no business seeing it, and the
// panel is not rendered for them at all.
//
// `values_withheld` is the one field a caller must not ignore. For a bank
// account or a national ID the ledger records that the field changed and
// deliberately does not copy the values, so a null `oldValue` means two
// different things depending on it. Rendering both the same way would tell
// somebody a bank account had been cleared when it had been changed.
// ---------------------------------------------------------------------------

import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";
import { auditDateBounds, likePattern, WHO_NONE, type AuditFilter } from "@/engine/audit-search";

export type EditAction = "INSERT" | "UPDATE" | "DELETE";

export interface EditHistoryEntry {
  id: string;
  action: EditAction;
  /** null for a creation or a deletion: those are facts about the row, not a field. */
  fieldName: string | null;
  oldValue: string | null;
  newValue: string | null;
  /** The values are not recorded on purpose. A null above is "withheld", not "empty". */
  valuesWithheld: boolean;
  /** Null where the edit was made with no session — a seed, or a migration. */
  changedByEmail: string | null;
  changedAt: string;
  /** Why it changed, where the change had to say (a product's Ref%, 0164). */
  reason: string | null;
}

/**
 * One record's history, newest first.
 *
 * `table` is the table the record lives in, as `audited_tables` names it. A
 * table that is not audited simply has no rows, which is why this takes the
 * name rather than an enum: the registry is data, and a caller that hardcoded
 * the list would be a second copy of it.
 */
export async function fetchEditHistory(
  table: string,
  recordId: string,
  limit = 100,
): Promise<EditHistoryEntry[]> {
  /*
   * A product's price moved to `product_costs` in 0166, keyed by the product's
   * id, so its edits are read beside the product's own. Only the edits: the
   * cost row being created or removed with the product is the product's own
   * insert or delete said twice. Readers without Costs get none of them back.
   */
  const tables = table === "products" ? ["products", "product_costs"] : [table];
  const { data, error } = await requireSupabase()
    .from("field_changes")
    .select(
      "id, table_name, action, field_name, old_value, new_value, values_withheld," +
        " changed_by_email, changed_at",
    )
    .in("table_name", tables)
    .eq("record_id", recordId)
    .order("changed_at", { ascending: false })
    .limit(limit);
  if (error) fail("fetchEditHistory", error);
  const reasons = table === "products" ? await fetchRefPercentReasons(recordId) : new Map();
  const rows = (data ?? []).filter(
    (r: any) => r.table_name === table || r.action === "UPDATE",
  );
  return rows.map((r: any) => ({
    id: r.id,
    action: r.action,
    fieldName: r.field_name ?? null,
    oldValue: r.old_value ?? null,
    newValue: r.new_value ?? null,
    valuesWithheld: r.values_withheld === true,
    changedByEmail: r.changed_by_email ?? null,
    changedAt: r.changed_at,
    reason: r.field_name === "ref_percent" ? (reasons.get(r.changed_at) ?? null) : null,
  }));
}

/*
 * A Ref% change and its reason are written by two triggers in one statement
 * (0126 and 0164), so they carry the same transaction time, to the
 * microsecond. That is the join: there is no key between the two ledgers,
 * because neither may be rewritten to add one.
 */
async function fetchRefPercentReasons(productId: string): Promise<Map<string, string>> {
  const { data, error } = await requireSupabase()
    .from("ref_percent_changes")
    .select("reason, changed_at")
    .eq("product_id", productId);
  if (error) fail("fetchRefPercentReasons", error);
  return new Map((data ?? []).map((r: any) => [r.changed_at, r.reason]));
}

/** Which tables keep a history at all, so a screen can decide to offer the tab. */
export async function fetchAuditedTables(): Promise<string[]> {
  const { data, error } = await requireSupabase()
    .from("audited_tables")
    .select("table_name");
  if (error) fail("fetchAuditedTables", error);
  return (data ?? []).map((r: any) => r.table_name);
}

export interface VenueEditHistoryEntry extends EditHistoryEntry {
  tableName: string;
  recordId: string;
}

/**
 * The venue's recent edits, newest first, across every audited table.
 *
 * Deliberately not "every edit in the venue". The policy on `field_changes`
 * admits one section at a time — WRITE on the section that guards writes to
 * the audited table — so this returns what the reader is entitled to and the
 * screen says so. An owner sees all of it; somebody holding only
 * Administration sees access grants and venue parameters and nothing else.
 *
 * `table` narrows it, for the one question people actually arrive with:
 * what happened to the catalogue this week.
 */
export async function fetchVenueEditHistory(opts?: AuditFilter & {
  limit?: number;
}): Promise<VenueEditHistoryEntry[]> {
  const { data, error } = await venueQuery(opts ?? {}).limit(opts?.limit ?? 200);
  if (error) fail("fetchVenueEditHistory", error);
  return (data ?? []).map(toVenueEntry);
}

/*
 * Filters go to the database, not over the 200 already on screen: a search
 * for last March has to find last March, not the part of it that happens to
 * be among the most recent 200 edits. The same function builds the export's
 * query, so the file holds what the screen searched for.
 */
function venueQuery(f: AuditFilter) {
  const bounds = auditDateBounds(f.from, f.to);
  let q = requireSupabase()
    .from("field_changes")
    .select(
      "id, table_name, record_id, action, field_name, old_value, new_value," +
        " values_withheld, changed_by_email, changed_at",
    )
    .order("changed_at", { ascending: false })
    .order("id", { ascending: false });
  if (f.table) q = q.eq("table_name", f.table);
  if (f.action) q = q.eq("action", f.action);
  if (f.who === WHO_NONE) q = q.is("changed_by_email", null);
  else if (f.who?.trim()) q = q.ilike("changed_by_email", likePattern(f.who));
  if (bounds.gte) q = q.gte("changed_at", bounds.gte);
  if (bounds.lt) q = q.lt("changed_at", bounds.lt);
  return q;
}

function toVenueEntry(r: any): VenueEditHistoryEntry {
  return {
    id: r.id,
    tableName: r.table_name,
    recordId: r.record_id,
    action: r.action,
    fieldName: r.field_name ?? null,
    oldValue: r.old_value ?? null,
    newValue: r.new_value ?? null,
    valuesWithheld: r.values_withheld === true,
    changedByEmail: r.changed_by_email ?? null,
    changedAt: r.changed_at,
    reason: null,
  };
}

/** The most an export reads. Past it the file says it stopped, rather than looking complete. */
export const AUDIT_EXPORT_CAP = 50_000;

/**
 * Everything matching, in pages: PostgREST answers at most 1000 rows a
 * request, and an export that silently held the first 1000 would be a trail
 * that looks complete and is not.
 */
export async function exportVenueEditHistory(
  f: AuditFilter,
): Promise<{ rows: VenueEditHistoryEntry[]; capped: boolean }> {
  const PAGE = 1000;
  const rows: VenueEditHistoryEntry[] = [];
  for (let from = 0; from < AUDIT_EXPORT_CAP; from += PAGE) {
    const { data, error } = await venueQuery(f).range(from, from + PAGE - 1);
    if (error) fail("exportVenueEditHistory", error);
    rows.push(...(data ?? []).map(toVenueEntry));
    if ((data ?? []).length < PAGE) return { rows, capped: false };
  }
  return { rows, capped: true };
}
