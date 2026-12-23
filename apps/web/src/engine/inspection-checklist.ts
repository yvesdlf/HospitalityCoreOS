// ---------------------------------------------------------------------------
// Room inspection checklists (HSK-004, 0292): which checklist a room uses,
// and what a set of answers means before it is saved.
// ---------------------------------------------------------------------------
// The database decides the score and refuses a pass with a critical item
// failed. This is the same rule, so the screen can say so before the
// inspector presses the button, not after.
// ---------------------------------------------------------------------------

export interface ChecklistItem { key: string; label: string; critical: boolean; maintenance: boolean }
export interface Checklist { id: string; familyId: string; name: string; roomTypeId: string | null; version: number; items: ChecklistItem[] }
export type Answers = Record<string, { passed: boolean | null; note: string }>;

/** A checklist for the room's own type wins; otherwise the one for every room; otherwise none. */
export function checklistFor(lists: Checklist[], roomTypeId: string | null): Checklist | null {
  return lists.find((c) => roomTypeId !== null && c.roomTypeId === roomTypeId)
    ?? lists.find((c) => c.roomTypeId === null)
    ?? null;
}

export interface Assessment {
  unanswered: number;
  score: number | null;
  criticalFailed: ChecklistItem[];
  maintenanceFailed: ChecklistItem[];
  canPass: boolean;
}

export function assess(list: Checklist, answers: Answers): Assessment {
  const unanswered = list.items.filter((i) => answers[i.key]?.passed == null).length;
  const failed = list.items.filter((i) => answers[i.key]?.passed === false);
  const passedCount = list.items.filter((i) => answers[i.key]?.passed === true).length;
  const criticalFailed = failed.filter((i) => i.critical);
  return {
    unanswered,
    // Rounded as Postgres rounds numeric: half away from zero.
    score: unanswered === 0 ? Math.round((100 * passedCount) / list.items.length) : null,
    criticalFailed,
    maintenanceFailed: failed.filter((i) => i.maintenance),
    canPass: unanswered === 0 && criticalFailed.length === 0,
  };
}

/** A new item's key from its label, unique within the list. */
export function keyFor(label: string, taken: string[]): string {
  const base = label.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "item";
  let k = base;
  for (let n = 2; taken.includes(k); n++) k = `${base}_${n}`;
  return k;
}
