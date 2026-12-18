// What a dashboard count says (INS-004, 0271). A section the reader cannot
// see comes back null, and is said so: "not shared with you" and "nothing
// waiting" are different statements.
export type Count = number | null;

export interface CountLine { label: string; value: string; tone: "none" | "ok" | "attention" | "hidden" }

export function countLine(label: string, n: Count, opts: { attentionAt?: number } = {}): CountLine {
  if (n === null || n === undefined) return { label, value: "Not shared with you", tone: "hidden" };
  if (n === 0) return { label, value: "None", tone: "ok" };
  return { label, value: String(n), tone: n >= (opts.attentionAt ?? 1) ? "attention" : "none" };
}

export function parseCounts(raw: Record<string, unknown> | null | undefined): Record<string, Count> {
  const out: Record<string, Count> = {};
  for (const [k, v] of Object.entries(raw ?? {})) out[k] = v === null || v === undefined ? null : Number(v);
  return out;
}
