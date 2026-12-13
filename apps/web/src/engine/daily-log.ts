// ---------------------------------------------------------------------------
// The daily log's drafts on this device (LOG-003)
// ---------------------------------------------------------------------------
// A manager writes the log at the end of a long night, often on a phone in a
// basement office with no signal. What they typed is kept on the device until
// the database has it, and restored when they come back. Pure, so the rule for
// "which copy wins" is tested rather than discovered.
// ---------------------------------------------------------------------------

export interface LocalDraft {
  text: string;
  /** When it was typed, ISO. */
  savedAt: string;
}

export function draftKey(orgId: string, onDate: string, field: string): string {
  return `hcos.dailyLog.${orgId}.${onDate}.${field}`;
}

/**
 * What to put back in the box, or null to keep the server's text.
 *
 * The device copy wins only if it is different and was typed at or after the
 * server's last save. An older device copy loses: somebody else (or the same
 * person on another device) saved since, and quietly restoring the older
 * words would overwrite theirs on the next autosave.
 */
export function draftToRestore(
  local: LocalDraft | null, serverText: string | null, serverUpdatedAt: string | null,
): string | null {
  if (!local) return null;
  if (local.text === (serverText ?? "")) return null;
  if (serverUpdatedAt && Date.parse(local.savedAt) < Date.parse(serverUpdatedAt)) return null;
  return local.text;
}

export type SaveState = "saved" | "saving" | "on-device" | "locked";

/** What the line under the box says. "Saved" is only ever said when the database said it. */
export function saveStateLabel(s: SaveState): string {
  switch (s) {
    case "saved": return "Saved";
    case "saving": return "Saving…";
    case "on-device": return "Kept on this device. It will save when the connection is back.";
    case "locked": return "Submitted and locked";
  }
}

// ── The day's figures (LOG-004) ─────────────────────────────────────────────

export type PullKind = "SALES" | "COVERS" | "WEATHER";

export interface Pull {
  id: string;
  kind: PullKind;
  source: string;
  takenAt: string;
  takenByEmail: string | null;
  payload: Record<string, unknown>;
  overrideValue: number | null;
  overrideReason: string | null;
}

/** The newest pull of each kind. Older ones stay in the table, beside it. */
export function latestByKind(pulls: Pull[]): Partial<Record<PullKind, Pull>> {
  const out: Partial<Record<PullKind, Pull>> = {};
  for (const p of pulls) {
    const seen = out[p.kind];
    if (!seen || Date.parse(p.takenAt) > Date.parse(seen.takenAt)) out[p.kind] = p;
  }
  return out;
}

/**
 * Covers as the log states them. With an override, both numbers, because
 * the spec says so and because "97" alone hides that the till said 80.
 * Unknown is said as unknown: a day with no takings is not an empty room.
 */
export function coversLine(p: Pull | undefined): string {
  if (!p) return "Not pulled yet";
  const pulled = p.payload.covers;
  const till = pulled === null || pulled === undefined ? "unknown" : String(pulled);
  if (p.overrideValue === null) return till === "unknown" ? "Unknown: no covers were recorded in the takings" : till;
  return `${p.overrideValue} (the takings said ${till}: ${p.overrideReason})`;
}

// ── Events in the area (LOG-005) ────────────────────────────────────────────

/**
 * What an event does to the forecast, in the words the forecast uses (0107):
 * either a number of covers that replaces the estimate, or extra covers on
 * top of it. The table refuses both at once, so the order here is not a
 * precedence.
 */
export function eventEffect(e: { coversOverride: number | null; coversExtra: number | null }): string {
  if (e.coversOverride !== null) return `forecast set to ${e.coversOverride} covers`;
  if (e.coversExtra !== null) return `${e.coversExtra >= 0 ? "+" : ""}${e.coversExtra} covers on the forecast`;
  return "no change to the forecast";
}
