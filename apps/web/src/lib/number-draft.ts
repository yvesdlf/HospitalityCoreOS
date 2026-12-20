// ---------------------------------------------------------------------------
// What a half-typed number box holds, and when it becomes a number
// ---------------------------------------------------------------------------
// Number boxes used to be controlled by the number itself:
//   onChange={(e) => setYield(parseFloat(e.target.value) || 1)}
// Clearing the box to type 24 made it 1 again at once, so typing gave 12 or
// 124; "0." parsed to 0 and the decimal point vanished, so 0.5 could not be
// typed at all. yves hit it on the recipe yield (fix list, 20 Dec 2026).
//
// The box now holds the text as typed. A complete number is passed on as it
// is typed; a blank or half-typed one ("", "-", "0.", "1e") is left alone
// until the box loses focus, when it goes back to the last good number.
// ---------------------------------------------------------------------------

export interface NumberRule {
  min?: number;
  max?: number;
  /** Whole numbers only (covers, pack counts). */
  integer?: boolean;
}

/** The number this text means, or null while it is blank, half-typed or out of range. */
export function parseDraft(text: string, rule: NumberRule = {}): number | null {
  const t = text.trim().replace(",", ".");
  if (t === "" || !/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  if (rule.integer && !Number.isInteger(n)) return null;
  if (rule.min !== undefined && n < rule.min) return null;
  if (rule.max !== undefined && n > rule.max) return null;
  return n;
}

/** What to show for a number that came from outside the box. */
export function showNumber(n: number | null | undefined): string {
  return n === null || n === undefined || Number.isNaN(n) ? "" : String(n);
}
