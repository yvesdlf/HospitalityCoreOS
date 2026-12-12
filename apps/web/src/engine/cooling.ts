// How long until a cooling reading is due, in words a cook reads across a
// kitchen. Pure, so the countdown on screen and its test agree.
export function dueIn(dueAt: string | null, now: number): { text: string; late: boolean } | null {
  if (!dueAt) return null;
  const minutes = Math.round((new Date(dueAt).getTime() - now) / 60000);
  const late = minutes < 0;
  const m = Math.abs(minutes);
  const span = m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} min` : `${m} min`;
  return { text: late ? `${span} overdue` : `due in ${span}`, late };
}

export const STAGE_LABEL: Record<string, string> = { TWO_HOUR: "First-stage reading", SIX_HOUR: "Final reading" };
