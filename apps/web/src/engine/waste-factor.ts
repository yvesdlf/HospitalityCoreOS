// ---------------------------------------------------------------------------
// Ref% (waste factor): when to ask why, and when to ask the person to look
// ---------------------------------------------------------------------------
// The database refuses a signed-in change to a product's Ref% without a
// reason (0164). This decides, before the save, whether the save will need
// one, so the screen asks rather than sending a write that will be refused.
// ---------------------------------------------------------------------------

/** Above this, the figure is shown with a warning. It is not refused. */
export const REF_PERCENT_WARN_ABOVE = 50;

/**
 * Whether a save moves Ref% and so needs a reason. Compared at the column's
 * precision, numeric(5, 2), because that is what the database compares: a
 * form that turns 12.5 into 12.500001 has not changed anything it stores.
 */
export function refPercentChanged(before: number | null | undefined, after: number | null | undefined): boolean {
  const at = (n: number | null | undefined) => (n == null || Number.isNaN(n) ? null : Math.round(n * 100));
  return at(before) !== at(after);
}

/**
 * A warning for a Ref% over 50, or null. Half the purchase lost is real for
 * a whole fish taken to fillets, and it is also what a yield typed into the
 * Ref% box looks like (yield 70 % entered as Ref% 70 %), which doubles the
 * cost of every portion. So it is said, not refused.
 */
export function refPercentWarning(ref: number | null | undefined): string | null {
  if (ref == null || Number.isNaN(ref) || ref <= REF_PERCENT_WARN_ABOVE) return null;
  const yieldLeft = Math.round((100 - ref) * 100) / 100;
  return `Ref% ${ref} means only ${yieldLeft}% of what is bought reaches the plate. ` +
    `If ${ref}% is the yield, enter it under Yield % instead.`;
}
