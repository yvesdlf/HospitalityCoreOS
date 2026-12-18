// ---------------------------------------------------------------------------
// INC-002: who a comment mentions
// ---------------------------------------------------------------------------
// A mention is written "@name" where name is the part of a member's email
// before the @. Only people who are members are matched: the database
// refuses anybody else, and a typo should say so rather than vanish.
// ---------------------------------------------------------------------------

export interface Mentionable { userId: string; email: string | null }

export const handleOf = (email: string) => email.split("@")[0].toLowerCase();

export function findMentions(body: string, people: Mentionable[]): { userIds: string[]; unknown: string[] } {
  const byHandle = new Map<string, string>();
  for (const p of people) if (p.email) byHandle.set(handleOf(p.email), p.userId);
  const userIds = new Set<string>();
  const unknown = new Set<string>();
  // A handle follows a space or the start, so an email address in the text is not a mention.
  for (const m of body.matchAll(/(?:^|\s)@([a-z0-9._-]+)/gi)) {
    const h = m[1].replace(/[.]+$/, "").toLowerCase();
    const id = byHandle.get(h);
    if (id) userIds.add(id); else unknown.add(h);
  }
  return { userIds: [...userIds], unknown: [...unknown] };
}
