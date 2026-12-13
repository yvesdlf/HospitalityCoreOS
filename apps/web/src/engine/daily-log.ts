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
