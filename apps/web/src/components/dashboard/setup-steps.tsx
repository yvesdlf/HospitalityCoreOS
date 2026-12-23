// ---------------------------------------------------------------------------
// First-run set-up, on the dashboard, for whoever runs the venue
// ---------------------------------------------------------------------------
// Shown to an owner or admin until every step is done. Hiding it folds it to
// one line rather than losing it, because "where was that list" is the
// question a week later. Confirmations are kept on this device: they are a
// reminder for the person doing the set-up, and nothing is allowed or
// refused because of them.
// ---------------------------------------------------------------------------

import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Circle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";
import { isSupabaseConfigured } from "@/lib/supabase";
import { fetchSetupFacts } from "@/data/setup";
import { setupSteps, type SetupFacts, type SetupStepId } from "@/engine/setup-steps";

const key = (org: string) => `hcos.setup.${org}`;
function readSaved(org: string): { confirmed: SetupStepId[]; hidden: boolean } {
  try { return { confirmed: [], hidden: false, ...JSON.parse(localStorage.getItem(key(org)) ?? "{}") }; }
  catch { return { confirmed: [], hidden: false }; }
}

export function SetupSteps() {
  const org = useAuthStore((s) => s.activeOrg);
  const session = useAuthStore((s) => s.session);
  const runsVenue = org?.role === "OWNER" || org?.role === "ADMIN";
  const [facts, setFacts] = useState<SetupFacts | null>(null);
  const [saved, setSaved] = useState(() => (org ? readSaved(org.id) : { confirmed: [], hidden: false }));

  // Keyed on who and where, not on the session and venue objects: those are
  // replaced on every token refresh, and the steps do not change with a token.
  const userId = session?.user.id ?? null;
  const orgId = org?.id ?? null;
  useEffect(() => {
    if (!isSupabaseConfigured || !userId || !runsVenue || !orgId) return;
    setSaved(readSaved(orgId));
    let live = true;
    fetchSetupFacts().then((f) => { if (live) setFacts(f); }).catch(() => {});
    return () => { live = false; };
  }, [userId, runsVenue, orgId]);

  const steps = useMemo(() => (facts ? setupSteps(facts, new Set(saved.confirmed)) : []), [facts, saved.confirmed]);
  if (!facts || !org || steps.length === 0) return null;
  const done = steps.filter((s) => s.done).length;
  if (done === steps.length) return null;

  const store = (next: typeof saved) => { setSaved(next); localStorage.setItem(key(org.id), JSON.stringify(next)); };

  if (saved.hidden) {
    return (
      <p className="mb-4 text-sm text-muted-foreground" data-testid="setup-folded">
        Venue set-up: {done} of {steps.length} done.{" "}
        <button type="button" className="underline underline-offset-4" onClick={() => store({ ...saved, hidden: false })}>Show the steps</button>
      </p>
    );
  }

  return (
    <Card className="mb-6" data-testid="setup-steps">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div>
          <CardTitle className="text-base">Set up {facts.venueName}</CardTitle>
          <p className="text-sm text-muted-foreground">{done} of {steps.length} done. In this order, each step makes the next one simpler.</p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => store({ ...saved, hidden: true })}>Hide for now</Button>
      </CardHeader>
      <CardContent>
        <ol className="space-y-3">
          {steps.map((s, i) => (
            <li key={s.id} className="flex items-start gap-3">
              {s.done
                ? <Check className="mt-0.5 size-4 shrink-0 text-status-success" aria-label="Done" />
                : <Circle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-label="Not done" />}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-3">
                  <Link to={s.to} className="font-medium underline-offset-4 hover:underline">{i + 1}. {s.title}</Link>
                  {s.confirmable && !s.done && (
                    <button type="button" className="text-xs text-muted-foreground underline underline-offset-4"
                      onClick={() => store({ ...saved, confirmed: [...saved.confirmed, s.id] })}>
                      Looks right
                    </button>
                  )}
                </div>
                <p className="text-sm text-muted-foreground">{s.detail}</p>
              </div>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
