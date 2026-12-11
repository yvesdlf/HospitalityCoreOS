import Decimal from "decimal.js";

/**
 * Group labels on a card's lines ("Sauce", "Garnish").
 *
 * A group is a label on the line, not a container (0173): the card shows a
 * heading wherever the label changes, and a subtotal under each heading. Two
 * runs with the same label far apart on the card are two headings, because
 * that is how the card reads top to bottom; merging them would print lines
 * out of the order the cook works in.
 *
 * Every line is costed. There are no optional lines (yves, 2026-12-11), so a
 * subtotal and the card's total always add up.
 */

export const GROUP_LABEL_MAX = 40;

/** What the database accepts (0173): trimmed, 1–40 characters, or null. */
export function tidyGroupLabel(label: string | null | undefined): string | null {
  const t = (label ?? "").trim();
  if (t === "") return null;
  return t.slice(0, GROUP_LABEL_MAX).trimEnd();
}

export interface LineGroup<T> {
  label: string | null;
  /** Index of the run's first line in the card, so rows keep their real position. */
  start: number;
  lines: T[];
  subtotal: Decimal;
}

export function groupLines<T extends { groupLabel?: string | null; lineCost: Decimal.Value }>(
  lines: readonly T[],
): LineGroup<T>[] {
  const runs: LineGroup<T>[] = [];
  lines.forEach((line, i) => {
    const label = tidyGroupLabel(line.groupLabel);
    const last = runs[runs.length - 1];
    if (last && last.label === label) {
      last.lines.push(line);
      last.subtotal = last.subtotal.plus(line.lineCost);
    } else {
      runs.push({ label, start: i, lines: [line], subtotal: new Decimal(line.lineCost) });
    }
  });
  return runs;
}

/** True when the card has any label at all; an ungrouped card shows no headings. */
export function hasGroups(lines: readonly { groupLabel?: string | null }[]): boolean {
  return lines.some((l) => tidyGroupLabel(l.groupLabel) !== null);
}
