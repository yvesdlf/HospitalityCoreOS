// ---------------------------------------------------------------------------
// AST-011: the variance report of an asset audit
// ---------------------------------------------------------------------------
// Pure, so the screen and the CSV say the same thing. "Not checked" is its
// own line (AGENTS.md 10): an auditor who ran out of time has not declared
// the plant lost, and a report that folds the two together overstates loss.
// The share found is of what was checked, with the unchecked count beside it,
// for the same reason.
// ---------------------------------------------------------------------------

export type AuditResult = "FOUND" | "FOUND_ELSEWHERE" | "MISSING" | "UNREGISTERED";

export interface AuditLine {
  id: string;
  assetId: string | null;
  label: string;
  expectedLocation: string | null;
  foundLocation: string | null;
  result: AuditResult | null;
  note: string | null;
}

export interface AuditVariance {
  onRegister: number;
  found: number;
  foundElsewhere: number;
  missing: number;
  notChecked: number;
  unregistered: number;
  /** Of the register lines that were checked, the share found anywhere; null if none checked. */
  foundShare: number | null;
  actions: { lineId: string; label: string; action: string }[];
}

export function auditVariance(lines: AuditLine[]): AuditVariance {
  const reg = lines.filter((l) => l.assetId !== null);
  const count = (r: AuditResult | null) => reg.filter((l) => l.result === r).length;
  const found = count("FOUND");
  const foundElsewhere = count("FOUND_ELSEWHERE");
  const missing = count("MISSING");
  const checked = found + foundElsewhere + missing;
  const actions: AuditVariance["actions"] = [];
  for (const l of lines) {
    if (l.result === "MISSING") actions.push({ lineId: l.id, label: l.label, action: "Request its disposal as lost, or find it" });
    else if (l.result === "FOUND_ELSEWHERE") actions.push({ lineId: l.id, label: l.label, action: `Moves to ${l.foundLocation ?? "the place found"} on the register when the audit is closed` });
    else if (l.result === "UNREGISTERED") actions.push({ lineId: l.id, label: l.label, action: "Register it" });
  }
  return {
    onRegister: reg.length, found, foundElsewhere, missing,
    notChecked: reg.filter((l) => l.result === null).length,
    unregistered: lines.filter((l) => l.result === "UNREGISTERED").length,
    foundShare: checked === 0 ? null : Math.round(((found + foundElsewhere) / checked) * 1000) / 10,
    actions,
  };
}
