// ---------------------------------------------------------------------------
// Candidates' and staff details in invites (WSP-008)
// ---------------------------------------------------------------------------
// A calendar invite is copied to every invitee's calendar and provider, and
// cannot be recalled. So nothing puts a candidate's or an employee's details
// in one until an owner of the venue has said so here, for that kind of
// person (0180). The database stamps who signed and when, and a sign-off is
// withdrawn rather than edited or deleted, so this list is the history.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { UserCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  fetchPeopleDataAuthorisations, signOffPeopleData, withdrawPeopleData,
  type PeopleDataAuthorisation, type PeopleDataScope,
} from "@/data/repository";

// Year first, so no reader in any country takes 03/04 the wrong way round.
const formatDate = (iso: string) => iso.slice(0, 10);

const SCOPES: { scope: PeopleDataScope; label: string }[] = [
  { scope: "CANDIDATES", label: "Candidates' details" },
  { scope: "STAFF", label: "Staff details" },
];

export function PeopleDataInvitesCard({ isOwner }: { isOwner: boolean }) {
  const [rows, setRows] = useState<PeopleDataAuthorisation[] | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = () => fetchPeopleDataAuthorisations().then(setRows).catch(() => setRows([]));
  useEffect(() => { void load(); }, []);

  const act = async (fn: () => Promise<void>, done: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
      await load();
    } catch (err) {
      toast.error("Not changed", { description: err instanceof Error ? err.message : String(err) });
    } finally { setBusy(false); }
  };

  return (
    <Card data-testid="people-data-invites">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm font-medium">
          <UserCheck className="size-4" />People's details in invites
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-muted-foreground">
          A calendar invite is copied to everyone it is sent to and cannot be
          taken back. Interview and meeting invites leave out candidates' and
          staff details until an owner allows them here.
        </p>
        {rows === null ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : (
          SCOPES.map(({ scope, label }) => {
            const standing = rows.find((r) => r.scope === scope && !r.revokedAt);
            return (
              <div key={scope} className="space-y-2 rounded-md border border-border p-3">
                <p className="text-sm font-medium">{label}</p>
                {standing ? (
                  <p className="text-sm" data-testid={`standing-${scope}`}>
                    Allowed by {standing.grantedByEmail ?? "an owner"} on {formatDate(standing.grantedAt)}
                    {standing.note ? `: ${standing.note}` : ""}
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground" data-testid={`standing-${scope}`}>Not allowed</p>
                )}
                {isOwner && (standing ? (
                  <Button size="sm" variant="outline" disabled={busy}
                    onClick={() => act(() => withdrawPeopleData(standing.id), `${label} no longer allowed in invites`)}>
                    Withdraw
                  </Button>
                ) : (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="space-y-1">
                      <Label htmlFor={`note-${scope}`} className="text-xs">Why (optional)</Label>
                      <Input id={`note-${scope}`} className="h-8 w-64" value={notes[scope] ?? ""}
                        onChange={(e) => setNotes((n) => ({ ...n, [scope]: e.target.value }))} />
                    </div>
                    <Button size="sm" disabled={busy}
                      onClick={() => act(() => signOffPeopleData(scope, notes[scope] ?? ""), `${label} allowed in invites`)}>
                      Allow
                    </Button>
                  </div>
                ))}
              </div>
            );
          })
        )}
        {rows && rows.some((r) => r.revokedAt) && (
          <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Earlier sign-offs</summary>
            <ul className="mt-2 space-y-1">
              {rows.filter((r) => r.revokedAt).map((r) => (
                <li key={r.id}>
                  {SCOPES.find((s) => s.scope === r.scope)?.label}: allowed by {r.grantedByEmail ?? "an owner"} on{" "}
                  {formatDate(r.grantedAt)}, withdrawn by {r.revokedByEmail ?? "an owner"} on {formatDate(r.revokedAt!)}
                </li>
              ))}
            </ul>
          </details>
        )}
        {!isOwner && <p className="text-xs text-muted-foreground">Only an owner of this venue can change this.</p>}
      </CardContent>
    </Card>
  );
}
