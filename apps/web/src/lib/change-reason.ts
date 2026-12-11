/**
 * Ask why a role, membership or access grant is changing.
 *
 * The database refuses these changes without a reason (0158), so asking here
 * is not politeness: a blank answer would only produce a refusal a moment
 * later. Returns null when the person cancels or gives nothing.
 */
export function askChangeReason(
  what: string,
  ask: (message: string) => string | null = (m) => window.prompt(m),
  keptIn = "the venue's permission log",
): string | null {
  const answer = ask(`Why? ${what}\n\nThis is kept in ${keptIn}.`);
  const reason = answer?.trim() ?? "";
  return reason === "" ? null : reason;
}
