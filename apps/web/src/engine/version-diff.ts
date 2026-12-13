// ---------------------------------------------------------------------------
// Two saved versions of a recipe or product, side by side (AUD-003)
// ---------------------------------------------------------------------------
// entity_versions (0170) keeps the whole thing at every save. Reading two of
// those JSON blobs is not something a chef can do; this turns them into the
// fields that differ and, for a recipe, the lines that were added, removed
// or changed.
//
// Lines are matched by their own id first, then by what they use: a line
// deleted and re-added for the same ingredient is "changed", not "removed and
// added", because that is how the chef would describe it.
//
// Pure, so the same function can say what a revert (AUD-004) would undo.
// ---------------------------------------------------------------------------

export type Snapshot = Record<string, unknown>;

export interface FieldDiff { key: string; before: unknown; after: unknown }

export interface LineDiff {
  status: "added" | "removed" | "changed";
  /** product_id or sub_recipe_id, for the caller to name. */
  uses: string | null;
  usesKind: "product" | "preparation" | null;
  before: Snapshot | null;
  after: Snapshot | null;
  /** Changed fields of a changed line. */
  fields: FieldDiff[];
}

export interface VersionDiff { fields: FieldDiff[]; lines: LineDiff[] }

/** Bookkeeping, not content: a difference here is not one a reader made. */
const NOISE = new Set([
  "id", "org_id", "version", "created_at", "updated_at", "lines", "created_by", "updated_by",
  "line_number", // order is shown by the list itself; renumbering is not an edit
]);

/** "0.10" and 0.1 and "0.1000" are the same quantity; arrays compare as sets of values in order. */
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if ((a === null || a === undefined) && (b === null || b === undefined)) return true;
  const na = typeof a === "number" || (typeof a === "string" && a.trim() !== "" && !Number.isNaN(Number(a)));
  const nb = typeof b === "number" || (typeof b === "string" && b.trim() !== "" && !Number.isNaN(Number(b)));
  if (na && nb) return Number(a) === Number(b);
  if (typeof a === "object" && typeof b === "object" && a !== null && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  return false;
}

function fieldDiffs(a: Snapshot, b: Snapshot, skip = NOISE): FieldDiff[] {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !skip.has(k)).sort();
  return keys.filter((k) => !same(a[k], b[k])).map((k) => ({ key: k, before: a[k] ?? null, after: b[k] ?? null }));
}

const usesOf = (l: Snapshot): string | null => (l.product_id as string) ?? (l.sub_recipe_id as string) ?? null;
const kindOf = (l: Snapshot): LineDiff["usesKind"] => (l.product_id ? "product" : l.sub_recipe_id ? "preparation" : null);
const LINE_NOISE = new Set(["id", "line_number", "recipe_id", "sub_recipe_parent_id", "org_id", "created_at", "updated_at"]);

export function diffVersions(before: Snapshot, after: Snapshot): VersionDiff {
  const fields = fieldDiffs(before, after);
  const linesA = Array.isArray(before.lines) ? (before.lines as Snapshot[]) : [];
  const linesB = Array.isArray(after.lines) ? (after.lines as Snapshot[]) : [];

  const matched = new Map<Snapshot, Snapshot>();
  const freeB = new Set(linesB);
  for (const a of linesA) {
    const byId = linesB.find((b) => freeB.has(b) && a.id && b.id === a.id);
    if (byId) { matched.set(a, byId); freeB.delete(byId); }
  }
  for (const a of linesA) {
    if (matched.has(a)) continue;
    const u = usesOf(a);
    const byUse = u ? linesB.find((b) => freeB.has(b) && usesOf(b) === u) : undefined;
    if (byUse) { matched.set(a, byUse); freeB.delete(byUse); }
  }

  const lines: LineDiff[] = [];
  for (const a of linesA) {
    const b = matched.get(a);
    if (!b) {
      lines.push({ status: "removed", uses: usesOf(a), usesKind: kindOf(a), before: a, after: null, fields: [] });
      continue;
    }
    const f = fieldDiffs(a, b, LINE_NOISE);
    if (f.length > 0) lines.push({ status: "changed", uses: usesOf(b), usesKind: kindOf(b), before: a, after: b, fields: f });
  }
  for (const b of linesB) {
    if (freeB.has(b)) lines.push({ status: "added", uses: usesOf(b), usesKind: kindOf(b), before: null, after: b, fields: [] });
  }
  return { fields, lines };
}

/** A value as a person reads it. */
export function showValue(v: unknown): string {
  if (v === null || v === undefined || v === "") return "—";
  if (Array.isArray(v)) return v.length === 0 ? "none" : v.join(", ");
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (typeof v === "object") return JSON.stringify(v);
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return String(Number(v));
  if (typeof v === "number") return String(Number(v));
  return String(v);
}
