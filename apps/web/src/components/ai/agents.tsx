// ---------------------------------------------------------------------------
// AI agents over MCP (INT-009, 0297)
// ---------------------------------------------------------------------------
// AgentAccessPanel: Administration > Connections. Only the appointed
// connection administrator switches agents on or off for the venue and sees
// every call.
//
// MyAgentsCard: Settings > Assistant. Any member, once agents are on, makes
// keys for themself, sees what their agents did, and settles their
// proposals. An agent cannot settle a proposal itself (the database refuses),
// so this is the one place a proposal becomes something done.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Bot, Copy } from "lucide-react";
import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/stores/auth-store";
import { amConnectionAdministrator } from "@/data/integrations";
import {
  createAgentKey, fetchAgentAccess, fetchAgentCalls, fetchAgentKeys, fetchProposals, mcpEndpoint, productNames,
  revokeAgentKey, setAgentAccess, settleProposal, type AgentCall, type AgentKey, type AgentProposal,
} from "@/data/agents";
import { addDays, venueToday } from "@/lib/today";
import { venue } from "@/lib/venue";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { timeZone: venue().timezone }) : "never");

function CallList({ calls, showPerson }: { calls: AgentCall[]; showPerson: boolean }) {
  if (calls.length === 0) return <p className="text-sm text-muted-foreground">No calls yet.</p>;
  return (
    <ul className="space-y-1 text-xs">
      {calls.map((c) => (
        <li key={c.id}>
          {when(c.calledAt)} · {showPerson && `${c.userEmail ?? "unknown"} · `}{c.tool ?? "sign-in"} ·{" "}
          {c.outcome === "OK" ? (c.rowCount === null ? "done" : `${c.rowCount} rows`)
            : <span className="text-destructive">{c.outcome === "REFUSED" ? "refused" : "failed"}{c.detail ? `: ${c.detail}` : ""}</span>}
        </li>
      ))}
    </ul>
  );
}

export function AgentAccessPanel() {
  const org = useAuthStore((s) => s.activeOrg);
  const [appointed, setAppointed] = useState<boolean | null>(null);
  const [access, setAccess] = useState<{ enabled: boolean; changedByEmail: string | null; changedAt: string | null } | null>(null);
  const [keys, setKeys] = useState<AgentKey[]>([]);
  const [calls, setCalls] = useState<AgentCall[]>([]);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const mine = await amConnectionAdministrator(org.id);
      setAppointed(mine);
      if (mine) {
        const [a, k, c] = await Promise.all([fetchAgentAccess(org.id), fetchAgentKeys(org.id), fetchAgentCalls(org.id)]);
        setAccess(a); setKeys(k); setCalls(c);
      }
    } catch (e) { toast.error("Could not load AI agents", { description: said(e) }); }
  }, [org]);
  useEffect(() => { void load(); }, [load]);
  if (appointed !== true || !access || !org) return null;

  async function flip() {
    if (!org || !access) return;
    const next = !access.enabled;
    if (!next && !window.confirm("Switch AI agents off? Every agent key stops working at its next call. The keys are kept, and work again if agents are switched back on.")) return;
    try { await setAgentAccess(org.id, next); toast.success(next ? "AI agents switched on" : "AI agents switched off"); await load(); }
    catch (e) { toast.error("Not changed", { description: said(e) }); }
  }
  async function revoke(k: AgentKey) {
    const reason = window.prompt(`Why is ${k.userEmail ?? "this person"}'s key "${k.name}" being revoked?`);
    if (reason === null) return;
    try { await revokeAgentKey(k.id, reason); toast.success("Revoked"); await load(); }
    catch (e) { toast.error("Not revoked", { description: said(e) }); }
  }
  const live = keys.filter((k) => !k.revokedAt && k.expiresOn >= venueToday());

  return (
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby="agents-title" data-testid="agent-access">
      <div className="space-y-1">
        <h3 id="agents-title" className="flex items-center gap-2 font-medium"><Bot className="size-4" aria-hidden="true" />AI agents (MCP)</h3>
        <p className="text-sm text-muted-foreground">
          An AI agent such as Claude can read the venue as one named person, using a key that person makes for themself.
          It sees what they see in the app and nothing more. It cannot post stock, takings, approvals or anything else:
          it leaves proposals, which the person does in the app or declines. Every call is recorded below.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        {access.enabled ? <StatusChip tone="success">On</StatusChip> : <StatusChip tone="neutral">Off</StatusChip>}
        <Button type="button" variant={access.enabled ? "outline" : "default"} onClick={() => void flip()}>
          {access.enabled ? "Switch AI agents off" : "Switch AI agents on"}
        </Button>
        {access.changedAt && <span className="text-xs text-muted-foreground">Last changed by {access.changedByEmail ?? "unknown"}, {when(access.changedAt)}</span>}
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-medium">Keys in use ({live.length})</h4>
        {live.length === 0 ? <p className="text-sm text-muted-foreground">Nobody has made one.</p> : (
          <ul className="divide-y rounded-md border">
            {live.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                <span className="font-medium">{k.userEmail ?? "unknown"}</span>
                <span>{k.name}</span>
                <span className="font-mono text-xs text-muted-foreground">…{k.hint}</span>
                <span className="text-xs text-muted-foreground">until {k.expiresOn} · last used {when(k.lastUsedAt)}</span>
                <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => void revoke(k)}>Revoke</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer font-medium">Recent agent calls ({calls.length})</summary>
        <div className="mt-2"><CallList calls={calls} showPerson /></div>
      </details>
    </section>
  );
}

export function MyAgentsCard() {
  const org = useAuthStore((s) => s.activeOrg);
  const userId = useAuthStore((s) => s.session?.user?.id ?? null);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [keys, setKeys] = useState<AgentKey[]>([]);
  const [calls, setCalls] = useState<AgentCall[]>([]);
  const [proposals, setProposals] = useState<AgentProposal[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [name, setName] = useState("Claude");
  const [expires, setExpires] = useState(() => addDays(venueToday(), 30));
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const a = await fetchAgentAccess(org.id);
      setEnabled(a.enabled);
      const [k, c, p] = await Promise.all([fetchAgentKeys(org.id), fetchAgentCalls(org.id, 30), fetchProposals(org.id)]);
      // The administrator sees everyone's keys and calls; this card is about mine.
      setKeys(k.filter((x) => x.userId === userId));
      const mine = new Set(k.filter((x) => x.userId === userId).map((x) => x.id));
      setCalls(c.filter((x) => x.keyId !== null && mine.has(x.keyId)));
      setProposals(p);
      setNames(await productNames([...new Set(p.flatMap((x) => (x.payload.lines ?? []).map((l) => l.product_id)))]));
    } catch (e) { toast.error("Could not load your AI agents", { description: said(e) }); }
  }, [org, userId]);
  useEffect(() => { void load(); }, [load]);
  if (!org || enabled === null) return null;

  const today = venueToday();
  async function make() {
    if (!org) return;
    setBusy(true);
    try { setSecret(await createAgentKey(org.id, name, expires)); await load(); }
    catch (e) { toast.error("The key was not made", { description: said(e) }); }
    finally { setBusy(false); }
  }
  async function revoke(k: AgentKey) {
    if (!window.confirm(`Revoke "${k.name}"? The agent using it stops at its next call.`)) return;
    try { await revokeAgentKey(k.id, "revoked by its holder"); toast.success("Revoked"); await load(); }
    catch (e) { toast.error("Not revoked", { description: said(e) }); }
  }
  async function settle(p: AgentProposal, status: "DONE" | "DECLINED") {
    const note = status === "DECLINED" ? window.prompt("Why not? (optional, the agent can read this)") : null;
    if (status === "DECLINED" && note === null) return;
    try { await settleProposal(p.id, status, note); await load(); }
    catch (e) { toast.error("Not changed", { description: said(e) }); }
  }
  const pending = proposals.filter((p) => p.status === "PENDING");

  return (
    <Card data-testid="my-agents">
      <CardHeader><CardTitle className="flex items-center gap-2"><Bot className="size-4" aria-hidden="true" />My AI agents (MCP)</CardTitle></CardHeader>
      <CardContent className="space-y-4 text-sm">
        <p className="text-muted-foreground">
          Give an AI agent such as Claude a key, and it can read this venue as you: the same sections and figures you see,
          nothing more. It cannot post stock, takings or approvals. When it wants something done, it leaves a proposal
          here, and you do it in the app or decline it.
        </p>
        {!enabled && <p>AI agents are switched off for this venue. Your connection administrator can switch them on in Administration, Connections.</p>}

        {pending.length > 0 && (
          <div className="space-y-2">
            <h4 className="font-medium">Waiting for you ({pending.length})</h4>
            <ul className="space-y-2">
              {pending.map((p) => (
                <li key={p.id} className="space-y-2 rounded-md border p-3">
                  <p className="font-medium">{p.summary}</p>
                  <ul className="list-disc pl-5 text-xs">
                    {(p.payload.lines ?? []).map((l, i) => (
                      <li key={i}>{names[l.product_id] ?? "a product you cannot see"}: {l.quantity} {l.unit}{l.reason ? ` (${l.reason})` : ""}</li>
                    ))}
                  </ul>
                  {p.payload.needed_by && <p className="text-xs">Needed by {p.payload.needed_by}</p>}
                  <p className="text-xs text-muted-foreground">Proposed {when(p.proposedAt)}. Nothing has been posted.</p>
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" nativeButton={false} render={<Link to={p.kind === "WASTE" ? "/inventory" : "/purchasing"} />}>
                      {p.kind === "WASTE" ? "Record it in Stock" : "Raise it in Purchasing"}
                    </Button>
                    <Button type="button" size="sm" onClick={() => void settle(p, "DONE")}>I have done it</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => void settle(p, "DECLINED")}>Decline</Button>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {enabled && (
          <>
            {secret && (
              <div className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3" role="status">
                <p className="font-medium">Copy this key now. It will not be shown again.</p>
                <div className="flex gap-2">
                  <Input readOnly value={secret} aria-label="The new agent key" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
                  <Button type="button" variant="outline" onClick={() => { void navigator.clipboard.writeText(secret); toast.success("Copied"); }}>
                    <Copy className="size-4" aria-hidden="true" />Copy
                  </Button>
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setSecret(null)}>I have stored it</Button>
              </div>
            )}
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end">
              <div className="space-y-1">
                <Label htmlFor="agent-name">Which agent will hold it</Label>
                <Input id="agent-name" value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="agent-expires">Stops working after</Label>
                <Input id="agent-expires" type="date" value={expires} min={addDays(today, 1)} max={addDays(today, 90)} onChange={(e) => setExpires(e.target.value)} />
              </div>
              <Button type="button" onClick={() => void make()} disabled={busy || !name.trim()}>Make a key</Button>
            </div>
            <details>
              <summary className="cursor-pointer font-medium">How to connect an agent</summary>
              <div className="mt-2 space-y-2 text-muted-foreground">
                <p>Add a remote MCP server at <code className="break-all">{mcpEndpoint}</code>, sending the key as the header <code>Authorization: Bearer &lt;key&gt;</code>.</p>
                <p>For Claude Code: <code className="break-all">claude mcp add --transport http hcos {mcpEndpoint} --header "Authorization: Bearer &lt;key&gt;"</code></p>
                <p>Keep the key as you would a password. Anyone holding it reads what you can read, until it expires or you revoke it.</p>
              </div>
            </details>
          </>
        )}

        {keys.length > 0 && (
          <div className="space-y-2">
            <h4 className="font-medium">My keys</h4>
            <ul className="divide-y rounded-md border">
              {keys.map((k) => {
                const expired = k.expiresOn < today;
                return (
                  <li key={k.id} className="flex flex-wrap items-center gap-2 p-2">
                    <span className="font-medium">{k.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">…{k.hint}</span>
                    {k.revokedAt ? <StatusChip tone="neutral">Revoked</StatusChip> : expired ? <StatusChip tone="warning">Expired</StatusChip> : <StatusChip tone="success">Working</StatusChip>}
                    <span className="text-xs text-muted-foreground">until {k.expiresOn} · last used {when(k.lastUsedAt)}</span>
                    {!k.revokedAt && !expired && <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => void revoke(k)}>Revoke</Button>}
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        {keys.length > 0 && (
          <details>
            <summary className="cursor-pointer font-medium">What my agents did ({calls.length})</summary>
            <div className="mt-2"><CallList calls={calls} showPerson={false} /></div>
          </details>
        )}
      </CardContent>
    </Card>
  );
}
