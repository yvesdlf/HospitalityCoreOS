// ---------------------------------------------------------------------------
// Costs and prices, granted by the person someone reports to (IAM-003)
// ---------------------------------------------------------------------------
// 0165 decided who may grant Costs: the person's direct superior, or an owner.
// This is where that person does it. It lists only the people the database
// says are theirs to decide (0167), so a row here is one the guard will accept
// — except a level above the caller's own, which the guard refuses and the
// select does not offer.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fetchCostsGrantsIDecide,
  setSectionAccess,
  type CostsGrantRow,
} from "@/data/administration";
import type { AccessLevel } from "@/data/repository";
import { askChangeReason } from "@/lib/change-reason";
import { isSupabaseConfigured } from "@/lib/supabase";
import { useSectionLevel } from "@/stores/access-store";
import { COSTS_SECTION } from "@/components/shared/hidden-cost";

const LEVELS: { value: AccessLevel; label: string }[] = [
  { value: "NONE", label: "No access" },
  { value: "READ", label: "Can see costs" },
  { value: "WRITE", label: "Can see and edit costs" },
];
const RANK: Record<AccessLevel, number> = { NONE: 0, READ: 1, WRITE: 2 };

export function CostsAccessCard() {
  const [rows, setRows] = useState<CostsGrantRow[]>([]);
  const mine = useSectionLevel(COSTS_SECTION);

  const load = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    try {
      setRows(await fetchCostsGrantsIDecide());
    } catch {
      // Not knowing whose costing you decide is the same as deciding nobody's:
      // the card stays away rather than blanking the page.
      setRows([]);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (rows.length === 0) return null;

  async function change(row: CostsGrantRow, level: AccessLevel) {
    const reason = askChangeReason(
      `Change what ${row.fullName} may do with costs and prices.`);
    if (!reason) { toast.info("Not changed: an access change needs a reason"); return; }
    try {
      await setSectionAccess(row.userId, COSTS_SECTION, level, null, reason);
      await load();
    } catch (err) {
      toast.error("Could not change their access to costs", {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return (
    <Card size="sm" className="mb-4">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Lock className="size-4" aria-hidden />
          Costs and prices for the people who report to you
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="mb-3 text-sm text-muted-foreground">
          Nobody gets costs from their role. You decide for the people who
          report to you, and you cannot give more than you hold.
        </p>
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.userId} className="flex items-center justify-between gap-4 py-2">
              <span className="truncate">{r.fullName}</span>
              <select
                aria-label={`Costs access for ${r.fullName}`}
                className="h-8 rounded-md border bg-background px-2 text-sm"
                value={r.level}
                onChange={(e) => void change(r, e.target.value as AccessLevel)}
              >
                {LEVELS.map((l) => (
                  <option key={l.value} value={l.value}
                    // The database refuses a grant above the granter's own;
                    // the current level stays selectable so it still shows.
                    disabled={RANK[l.value] > RANK[mine] && l.value !== r.level}>
                    {l.label}
                  </option>
                ))}
              </select>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
