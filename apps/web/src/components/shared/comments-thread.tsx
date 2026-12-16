// ---------------------------------------------------------------------------
// INC-002: the comments on a record, and adding one
// ---------------------------------------------------------------------------
// Whoever can read the record reads and adds to the thread (0254). Nothing
// is edited or removed; a correction is another comment.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { addComment, fetchComments, type CommentEntity, type RecordComment } from "@/data/comments";
import { fetchOrgPeople, type OrgPerson } from "@/data/people";
import { findMentions, handleOf } from "@/engine/mentions";
import { useAuthStore } from "@/stores/auth-store";

export function CommentsThread({ entityType, entityId }: { entityType: CommentEntity; entityId: string }) {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const [rows, setRows] = useState<RecordComment[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => fetchComments(entityType, entityId).then(setRows).catch(() => setRows([])), [entityType, entityId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { fetchOrgPeople().then(setPeople).catch(() => setPeople([])); }, []);

  const nameOf = (userId: string) => people.find((p) => p.userId === userId)?.email ?? "a colleague";

  async function send() {
    if (!orgId || !body.trim()) return;
    const { userIds, unknown } = findMentions(body, people);
    if (unknown.length) { toast.error(`Nobody here is called @${unknown.join(", @")}.`); return; }
    setBusy(true);
    try { await addComment(orgId, entityType, entityId, body.trim(), userIds); setBody(""); await load(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <section className="space-y-2" aria-label="Comments" data-testid="comments">
      <h3 className="font-medium">Comments</h3>
      {rows.length === 0 && <p className="text-sm text-muted-foreground">No comments yet.</p>}
      <ol className="space-y-2 text-sm">
        {rows.map((c) => (
          <li key={c.id} className="rounded-md border p-2" data-testid="comment">
            <div className="whitespace-pre-wrap">{c.body}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              {c.authorEmail}, {new Date(c.createdAt).toLocaleString()}
              {c.mentions.length > 0 && ` · told ${c.mentions.map(nameOf).join(", ")}`}
            </div>
          </li>
        ))}
      </ol>
      <Textarea aria-label="Add a comment" rows={2} value={body} onChange={(e) => setBody(e.target.value)}
        placeholder={`Add a comment. Mention somebody with @${people[0]?.email ? handleOf(people[0].email) : "name"}`} />
      <Button size="sm" variant="outline" disabled={busy || !body.trim()} onClick={() => void send()}>Comment</Button>
    </section>
  );
}
