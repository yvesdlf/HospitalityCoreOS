// ---------------------------------------------------------------------------
// NOT-004: the order of a person's day
// ---------------------------------------------------------------------------
// What is already late comes first, whatever kind it is: a missed fridge
// check and an overdue induction item are both things that should have been
// done. Then what has a time, soonest first, then what has none.
// ---------------------------------------------------------------------------

export type MyDayKind = "BRIEFING" | "TASK" | "CLEANING" | "REPAIR" | "HACCP" | "PREP";

export interface MyDayItem {
  kind: MyDayKind; ref: string; title: string; detail: string | null;
  dueAt: string | null; state: string;
}

const LATE = new Set(["OVERDUE", "MISSED", "REJECTED"]);

export const isLate = (i: MyDayItem) => LATE.has(i.state);

export function orderMyDay(items: MyDayItem[]): MyDayItem[] {
  return [...items].sort((a, b) => {
    // The briefing is read before the shift starts, so it leads even a late item (0252).
    const brief = Number(b.kind === "BRIEFING") - Number(a.kind === "BRIEFING");
    if (brief !== 0) return brief;
    const late = Number(isLate(b)) - Number(isLate(a));
    if (late !== 0) return late;
    if (a.dueAt && b.dueAt) return Date.parse(a.dueAt) - Date.parse(b.dueAt);
    if (a.dueAt || b.dueAt) return a.dueAt ? -1 : 1;
    return a.title.localeCompare(b.title);
  });
}

export const KIND_LABEL: Record<MyDayKind, string> = {
  BRIEFING: "Briefing", TASK: "My checklist", CLEANING: "Cleaning", REPAIR: "Repair", HACCP: "Food safety check", PREP: "Prep",
};

/** Where each kind is done. A checklist item has no page of its own for a cook. */
export const KIND_PATH: Record<MyDayKind, string | null> = {
  BRIEFING: "/daily-log", TASK: null, CLEANING: "/housekeeping", REPAIR: "/maintenance", HACCP: "/hygiene", PREP: "/production",
};
