/**
 * Moving a line on a recipe or preparation card.
 *
 * Line numbers are what the saved card is ordered by, and what a cook reads
 * off the printed sheet, so a move renumbers every line from 1. A gap or a
 * duplicate number would print two "3"s and save in whatever order Postgres
 * returned them.
 */
export function moveLine<T extends { lineNumber: number }>(lines: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= lines.length) return lines.map((l) => l);
  const target = Math.max(0, Math.min(lines.length - 1, to));
  const next = lines.slice();
  const [moved] = next.splice(from, 1);
  next.splice(target, 0, moved);
  return next.map((line, i) => ({ ...line, lineNumber: i + 1 }));
}
