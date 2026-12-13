// ---------------------------------------------------------------------------
// Who is told about a HACCP breach of each grade (HAC-006, 0189)
// ---------------------------------------------------------------------------
// The database decides and enforces both: only an owner or admin changes a
// route, and a critical breach always tells somebody. This card shows the
// rule and offers what the database would accept.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  fetchHaccpAlertRoutes, saveHaccpAlertRoute, type HaccpAlertRoute, type HaccpSeverity,
} from "@/data/repository";
import { useAuthStore } from "@/stores/auth-store";

const GRADES: { severity: HaccpSeverity; label: string; meaning: string }[] = [
  { severity: "CRITICAL", label: "Critical", meaning: "Reaches them through quiet hours and muted notifications." },
  { severity: "HIGH", label: "High", meaning: "Respects each person's quiet hours." },
  { severity: "MEDIUM", label: "Medium", meaning: "Respects each person's quiet hours." },
  { severity: "LOW", label: "Low", meaning: "" },
];

export function BreachAlertsCard() {
  const role = useAuthStore((s) => s.activeOrg?.role);
  const canManage = role === "OWNER" || role === "ADMIN";
  const [routes, setRoutes] = useState<HaccpAlertRoute[] | null>(null);
  const load = useCallback(() => { fetchHaccpAlertRoutes().then(setRoutes).catch(() => setRoutes(null)); }, []);
  useEffect(load, [load]);
  if (!routes || routes.length === 0) return null;

  return (
    <Card data-testid="breach-alerts">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <BellRing className="size-4" aria-hidden="true" />
          Who is told about a breach
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          A breach takes the grade of its sheet, set in the list below. Managers means owners and admins.
          {!canManage && " Only an owner or admin can change this."}
        </p>
        {GRADES.map((g) => {
          const route = routes.find((r) => r.severity === g.severity);
          return (
            <div key={g.severity} className="flex flex-wrap items-center gap-3">
              <label htmlFor={`route-${g.severity}`} className="w-20 font-medium">{g.label}</label>
              <select id={`route-${g.severity}`} disabled={!canManage}
                className="h-8 rounded-md border bg-transparent px-2 text-sm"
                value={route?.audienceRole ?? ""}
                onChange={async (e) => {
                  try {
                    await saveHaccpAlertRoute(g.severity, e.target.value || null);
                    toast.success(`${g.label} breaches: saved`);
                  } catch (err) {
                    toast.error("Not saved", { description: err instanceof Error ? err.message : String(err) });
                  }
                  load();
                }}>
                <option value="ADMIN">Managers</option>
                <option value="CHEF">Chefs</option>
                {g.severity !== "CRITICAL" && <option value="">Nobody: on the record only</option>}
              </select>
              {route?.audienceRole && g.meaning && (
                <span className="text-xs text-muted-foreground">{g.meaning}</span>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
