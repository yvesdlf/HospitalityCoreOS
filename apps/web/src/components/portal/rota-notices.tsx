// ---------------------------------------------------------------------------
// What changed on my rota (PPL-002, 0268)
// ---------------------------------------------------------------------------
// A shift published to me, moved, or taken away tells me. The notices are
// addressed to the employee (0211), so RLS returns only this person's own.
// The last seven days, since an older change is already on the shift list
// itself. A certificate about to lapse (0269) is here too: it decides
// whether the rota will take this person, so it belongs beside the rota.
// Rooms given to or taken from an attendant (HSK-003, 0295) are here too:
// they are the day's work in the same way a shift is.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { requireSupabase } from "@/lib/supabase";
import { useT } from "@/stores/locale-store";

const KINDS = ["SHIFT_PUBLISHED", "SHIFT_WITHDRAWN", "CERTIFICATE_EXPIRING", "ROOMS_ASSIGNED", "ROOMS_WITHDRAWN"] as const;
type NoticeKind = (typeof KINDS)[number];
const LABEL: Record<NoticeKind, string> = {
  SHIFT_PUBLISHED: "portal.rota.published",
  SHIFT_WITHDRAWN: "portal.rota.withdrawn",
  CERTIFICATE_EXPIRING: "portal.rota.certificate",
  ROOMS_ASSIGNED: "portal.rota.rooms",
  ROOMS_WITHDRAWN: "portal.rota.roomsGone",
};

interface Notice { id: string; kind: NoticeKind; body: string | null; createdAt: string }

export function RotaNotices() {
  const t = useT();
  const [notices, setNotices] = useState<Notice[]>([]);
  useEffect(() => {
    const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
    void requireSupabase().from("notifications").select("id, kind, body, created_at")
      .in("kind", [...KINDS]).gte("created_at", since)
      .order("created_at", { ascending: false }).limit(8)
      .then(({ data }) => setNotices(((data ?? []) as any[]).map((r) => ({ id: r.id, kind: r.kind, body: r.body ?? null, createdAt: r.created_at }))));
  }, []);
  if (notices.length === 0) return null;
  return (
    <Card data-testid="rota-notices">
      <CardContent className="space-y-2 pt-4 text-sm">
        <p className="font-medium">{t("portal.rota.notices")}</p>
        <ul className="space-y-1">
          {notices.map((n) => (
            <li key={n.id} className="flex gap-2">
              <span className={n.kind === "SHIFT_PUBLISHED" || n.kind === "ROOMS_ASSIGNED" ? "text-status-success" : "text-status-warning"}>
                {t(LABEL[n.kind])}
              </span>
              <span className="text-muted-foreground">{n.body}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
