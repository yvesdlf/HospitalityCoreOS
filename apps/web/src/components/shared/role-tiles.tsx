// ---------------------------------------------------------------------------
// The head chef's and HR's dashboard tiles (INS-004, 0271)
// ---------------------------------------------------------------------------
// Each line is a count of something waiting, linked to the screen where it
// is dealt with. The numbers are the database's for this reader; a section
// they cannot see says so rather than showing 0.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { countLine, parseCounts, type Count } from "@/engine/dashboard-counts";
import { fetchDashboardCounts } from "@/data/layouts";
import { useAuthStore } from "@/stores/auth-store";

// Keyed on the person as well as the venue: on a shared office machine the
// next person to sign in must not see the last one's counts.
let cached: { key: string; at: number; counts: Record<string, Count> } | null = null;

function useCounts(): Record<string, Count> | null {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const userId = useAuthStore((s) => s.session?.user.id ?? null);
  const [counts, setCounts] = useState<Record<string, Count> | null>(null);
  useEffect(() => {
    if (!orgId || !userId) return;
    const key = `${userId}:${orgId}`;
    if (cached && cached.key === key && Date.now() - cached.at < 30_000) { setCounts(cached.counts); return; }
    let live = true;
    void fetchDashboardCounts(orgId).then((raw) => {
      const c = parseCounts(raw);
      cached = { key, at: Date.now(), counts: c };
      if (live) setCounts(c);
    }).catch(() => { if (live) setCounts(null); });
    return () => { live = false; };
  }, [orgId, userId]);
  return counts;
}

function Tile({ title, lines, testId }: { title: string; testId: string; lines: { key: string; label: string; to: string; attentionAt?: number }[] }) {
  const counts = useCounts();
  if (!counts) return null;
  return (
    <section data-testid={testId}>
      <h2 className="mb-3 border-t pt-6 text-sm font-medium">{title}</h2>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {lines.map((l) => {
          const c = countLine(l.label, counts[l.key] ?? null, { attentionAt: l.attentionAt });
          return (
            <Link key={l.key} to={l.to} className="rounded-lg border p-3 hover:bg-muted">
              <div className="text-xs text-muted-foreground">{c.label}</div>
              <div className={`text-lg font-semibold tabular-nums ${
                c.tone === "attention" ? "text-status-warning" : c.tone === "hidden" ? "text-sm font-normal text-muted-foreground" : ""}`}>
                {c.value}
              </div>
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function PeopleTile() {
  return (
    <Tile title="People: who is waiting on you" testId="tile-people" lines={[
      { key: "leave_to_decide", label: "Leave to decide", to: "/human-resources" },
      { key: "corrections_to_decide", label: "Time corrections to decide", to: "/human-resources" },
      { key: "certificates_lapsing", label: "Certificates lapsing in 30 days", to: "/human-resources" },
      { key: "on_shift_now", label: "On shift now", to: "/human-resources", attentionAt: Number.POSITIVE_INFINITY },
    ]} />
  );
}

export function KitchenTile() {
  return (
    <Tile title="Kitchen: what is late and what is unsafe" testId="tile-kitchen" lines={[
      { key: "checks_overdue", label: "Food-safety checks overdue", to: "/hygiene" },
      { key: "checks_open_today", label: "Checks still open today", to: "/hygiene", attentionAt: Number.POSITIVE_INFINITY },
      { key: "breaches_today", label: "Breaches today", to: "/hygiene" },
      { key: "dishes_to_sign_off", label: "Dishes waiting for sign-off", to: "/recipes" },
      { key: "incidents_open", label: "Incidents not closed", to: "/incidents" },
    ]} />
  );
}
