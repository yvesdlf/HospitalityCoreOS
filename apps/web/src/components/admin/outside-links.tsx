// ---------------------------------------------------------------------------
// Administration > Connections: the venue's outside links, and who holds them
// ---------------------------------------------------------------------------
// Accounting, the till system, the AI provider and the licence are entered
// here once the venue is running. The database shows them only to an
// administrator an owner appointed (0282). This screen says who that is, and
// lets an owner change it. Being an admin is not enough.
//
// A credential is written and never read back. The screen shows only that
// one is set, because the browser is the last place a key to the accounts
// should be displayed.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { KeyRound, ShieldCheck } from "lucide-react";
import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/stores/auth-store";
import { fetchOrgPeople, type OrgPerson } from "@/data/people";
import {
  addConnection, amConnectionAdministrator, appointConnectionAdministrator, connectionHasSecret, fetchConnectionAdministrators,
  fetchConnections, removeConnectionAdministrator, setConnectionActive, setConnectionSecret,
  type Connection, type ConnectionAdministrator, type Provider,
} from "@/data/integrations";

interface Group {
  key: string; title: string; blurb: string;
  providers: { code: Provider; label: string }[];
  reference: string; secret: string;
}
const GROUPS: Group[] = [
  { key: "accounting", title: "Accounting", blurb: "Where invoices, credit notes and journals are sent.",
    providers: [{ code: "XERO", label: "Xero" }, { code: "QUICKBOOKS", label: "QuickBooks" }, { code: "SAGE", label: "Sage" }, { code: "ACCOUNTING_OTHER", label: "Other" }],
    reference: "Organisation or company ID", secret: "API key or client secret" },
  { key: "till", title: "Till system", blurb: "Where sales come from. Oracle Simphony is set up further down, where it runs.",
    providers: [{ code: "LIGHTSPEED", label: "Lightspeed" }, { code: "SQUARE", label: "Square" }, { code: "TOAST", label: "Toast" }, { code: "POS_OTHER", label: "Other" }],
    reference: "Location or account ID", secret: "API key or access token" },
  { key: "ai", title: "AI provider", blurb: "Used for photo, PDF and text import and the assistant, once those are switched on.",
    providers: [{ code: "AI_ANTHROPIC", label: "Anthropic (Claude)" }, { code: "AI_OPENAI", label: "OpenAI" }, { code: "AI_OLLAMA", label: "Local model (Ollama)" }, { code: "AI_OTHER", label: "Other" }],
    reference: "Account or workspace", secret: "API key" },
  { key: "licence", title: "Licence", blurb: "The venue's Hospitality Core OS licence.",
    providers: [{ code: "LICENCE", label: "Licence" }],
    reference: "Licence holder", secret: "Licence key" },
];
const labelOf = (p: Provider) => GROUPS.flatMap((g) => g.providers).find((x) => x.code === p)?.label ?? p;
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function OutsideLinks() {
  const org = useAuthStore((s) => s.activeOrg);
  const me = useAuthStore((s) => s.session?.user?.id ?? null);
  const isOwner = org?.role === "OWNER";
  const [admins, setAdmins] = useState<ConnectionAdministrator[]>([]);
  const [people, setPeople] = useState<OrgPerson[]>([]);
  const [appointed, setAppointed] = useState<boolean | null>(null);
  const [links, setLinks] = useState<Connection[]>([]);
  const [hasSecret, setHasSecret] = useState<Record<string, boolean>>({});
  const [pick, setPick] = useState("");
  const [showPast, setShowPast] = useState(false);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const [a, mine, p] = await Promise.all([fetchConnectionAdministrators(), amConnectionAdministrator(org.id), isOwner ? fetchOrgPeople() : Promise.resolve([])]);
      setAdmins(a); setAppointed(mine); setPeople(p);
      if (mine) {
        const keyed = GROUPS.flatMap((g) => g.providers.map((x) => x.code));
        const c = (await fetchConnections()).filter((x) => keyed.includes(x.provider));
        setLinks(c);
        const s = await Promise.all(c.map(async (x) => [x.id, await connectionHasSecret(x.id)] as const));
        setHasSecret(Object.fromEntries(s));
      } else setLinks([]);
    } catch (e) { toast.error("Could not load the outside links", { description: said(e) }); }
  }, [org, isOwner]);
  useEffect(() => { void load(); }, [load]);

  const current = admins.filter((a) => !a.removedAt);
  const past = admins.filter((a) => a.removedAt);
  const candidates = people.filter((p) => !current.some((a) => a.userId === p.userId) && p.role !== "VIEWER");
  const act = (p: Promise<unknown>, ok: string) => p.then(() => { toast.success(ok); return load(); }).catch((e) => toast.error("Not done", { description: said(e) }));

  return (
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby="outside-links-title" data-testid="outside-links">
      <div>
        <h3 id="outside-links-title" className="flex items-center gap-2 font-medium"><KeyRound className="size-4" aria-hidden="true" />Outside links: accounting, till, AI provider, licence</h3>
        <p className="text-sm text-muted-foreground">Entered once the venue is running. Only an administrator appointed by an owner can see or change them.</p>
      </div>

      <div className="space-y-2">
        <h4 className="text-sm font-medium">Who holds the keys</h4>
        {current.length === 0
          ? <p className="text-sm text-muted-foreground">Nobody is appointed yet.{isOwner ? " Appoint someone below. You can appoint yourself." : " Ask an owner to appoint someone."}</p>
          : <ul className="space-y-1 text-sm">{current.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-2">
                <ShieldCheck className="size-4 text-status-success" aria-hidden="true" />
                <span>{a.email ?? a.userId}{a.userId === me ? " (you)" : ""}</span>
                <span className="text-xs text-muted-foreground">appointed {a.appointedAt.slice(0, 10)} by {a.appointedByEmail ?? "an owner"}</span>
                {isOwner && org && <Button size="sm" variant="ghost" onClick={() => act(removeConnectionAdministrator(org.id, a.userId), "Removed")}>Remove</Button>}
              </li>))}</ul>}
        {isOwner && org && candidates.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <select aria-label="Person to appoint" className="h-8 rounded-md border bg-transparent px-2 text-sm" value={pick} onChange={(e) => setPick(e.target.value)}>
              <option value="">Choose a member…</option>
              {candidates.map((p) => <option key={p.userId} value={p.userId}>{p.email ?? p.userId}{p.userId === me ? " (you)" : ""} · {p.role.toLowerCase()}</option>)}
            </select>
            <Button size="sm" disabled={!pick} onClick={() => act(appointConnectionAdministrator(org.id, pick), "Appointed").then(() => setPick(""))}>Appoint</Button>
          </div>
        )}
        {past.length > 0 && (
          <div>
            <button type="button" className="text-xs text-muted-foreground underline-offset-4 hover:underline" onClick={() => setShowPast(!showPast)}>
              {showPast ? "Hide" : "Show"} earlier appointments ({past.length})
            </button>
            {showPast && <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">{past.map((a) => (
              <li key={a.id}>{a.email}: appointed {a.appointedAt.slice(0, 10)} by {a.appointedByEmail}, removed {a.removedAt!.slice(0, 10)} by {a.removedByEmail}</li>))}</ul>}
          </div>
        )}
      </div>

      {appointed === false && current.length > 0 && <p className="text-sm text-muted-foreground">You are not appointed, so the links themselves are hidden from you.</p>}
      {appointed && (
        <div className="grid gap-4 lg:grid-cols-2">
          {GROUPS.map((g) => <LinkGroup key={g.key} group={g} links={links.filter((l) => g.providers.some((p) => p.code === l.provider))} hasSecret={hasSecret} onChange={load} />)}
        </div>
      )}
    </section>
  );
}

function LinkGroup({ group, links, hasSecret, onChange }: { group: Group; links: Connection[]; hasSecret: Record<string, boolean>; onChange: () => Promise<void> }) {
  const [provider, setProvider] = useState<Provider>(group.providers[0].code);
  const [name, setName] = useState("");
  const [reference, setReference] = useState("");
  const [secret, setSecret] = useState("");
  // A local model (Ollama) is reached at an address on the venue's own
  // machine or network, and usually needs no key.
  const [address, setAddress] = useState("http://localhost:11434");
  const local = provider === "AI_OLLAMA";
  const needsAddress = local || provider === "AI_OTHER";
  const isAi = group.key === "ai";
  const [model, setModel] = useState("");
  const [priority, setPriority] = useState("");
  const [replace, setReplace] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); await onChange(); } catch (e) { toast.error("Not saved", { description: said(e) }); } finally { setBusy(false); }
  };
  const id = (s: string) => `${group.key}-${s}`;
  return (
    <div className="space-y-3 rounded-md border p-3" data-testid={`links-${group.key}`}>
      <div><h4 className="font-medium">{group.title}</h4><p className="text-xs text-muted-foreground">{group.blurb}</p></div>
      {links.length > 0 && (
        <ul className="space-y-2 text-sm">{links.map((l) => (
          <li key={l.id} className="space-y-1 rounded-md bg-muted/40 p-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{l.name}</span><span className="text-xs text-muted-foreground">{labelOf(l.provider)}</span>
              {l.settings.reference != null && <span className="text-xs text-muted-foreground">· {String(l.settings.reference)}</span>}
              {l.settings.base_url != null && <span className="font-mono text-xs text-muted-foreground">· {String(l.settings.base_url)}</span>}
              {l.settings.model != null && <span className="font-mono text-xs text-muted-foreground">· {String(l.settings.model)}</span>}
              {l.settings.priority != null && <span className="text-xs text-muted-foreground">· tried {String(l.settings.priority)}</span>}
              {l.provider === "AI_OLLAMA" && !hasSecret[l.id]
                ? <StatusChip tone="neutral">No key needed</StatusChip>
                : <StatusChip tone={hasSecret[l.id] ? "success" : "warning"}>{hasSecret[l.id] ? "Credential saved" : "No credential"}</StatusChip>}
              {!l.active && <StatusChip tone="neutral">Off</StatusChip>}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input type="password" autoComplete="new-password" aria-label={`New ${group.secret.toLowerCase()} for ${l.name}`} placeholder={hasSecret[l.id] ? "Replace the credential" : group.secret}
                value={replace[l.id] ?? ""} onChange={(e) => setReplace({ ...replace, [l.id]: e.target.value })} className="h-8 max-w-xs" />
              <Button size="sm" variant="outline" disabled={busy || !replace[l.id]} onClick={() => run(() => setConnectionSecret(l.id, replace[l.id]), "Credential saved").then(() => setReplace({ ...replace, [l.id]: "" }))}>Save</Button>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => setConnectionActive(l.id, !l.active), l.active ? "Turned off" : "Turned on")}>{l.active ? "Turn off" : "Turn on"}</Button>
            </div>
          </li>))}</ul>
      )}
      <form className="grid gap-2 sm:grid-cols-2" onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        void run(async () => {
          const settings: Record<string, string> = {};
          if (reference.trim()) settings.reference = reference.trim();
          if (needsAddress) settings.base_url = address.trim();
          if (isAi && model.trim()) settings.model = model.trim();
          if (isAi && priority.trim()) settings.priority = String(Number(priority));
          const newId = await addConnection({ provider, name: name.trim(), settings });
          if (secret) await setConnectionSecret(newId, secret);
        }, "Link added").then(() => { setName(""); setReference(""); setSecret(""); });
      }}>
        {group.providers.length > 1 && (
          <div className="space-y-1"><Label htmlFor={id("provider")}>Provider</Label>
            <select id={id("provider")} className="h-9 w-full rounded-md border bg-transparent px-2 text-sm" value={provider} onChange={(e) => setProvider(e.target.value as Provider)}>
              {group.providers.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
            </select></div>
        )}
        <div className="space-y-1"><Label htmlFor={id("name")}>Name</Label><Input id={id("name")} value={name} onChange={(e) => setName(e.target.value)} placeholder={`e.g. ${group.title} main`} /></div>
        <div className="space-y-1"><Label htmlFor={id("reference")}>{group.reference}</Label><Input id={id("reference")} value={reference} onChange={(e) => setReference(e.target.value)} /></div>
        {isAi && <div className="space-y-1"><Label htmlFor={id("model")}>Model{provider === "AI_ANTHROPIC" ? " (optional)" : ""}</Label><Input id={id("model")} value={model} onChange={(e) => setModel(e.target.value)} placeholder={provider === "AI_ANTHROPIC" ? "claude-sonnet-5-5" : local ? "e.g. llama3.2 (as Ollama lists it)" : "the provider's model name"} /></div>}
        {isAi && <div className="space-y-1"><Label htmlFor={id("priority")}>Order to try (1 first)</Label><Input id={id("priority")} inputMode="numeric" value={priority} onChange={(e) => setPriority(e.target.value.replace(/[^0-9]/g, ""))} placeholder="1" /></div>}
        {needsAddress && <div className="space-y-1 sm:col-span-2"><Label htmlFor={id("address")}>{local ? "Local address" : "API address (OpenAI-compatible)"}</Label><Input id={id("address")} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="http://localhost:11434" /></div>}
        <div className="space-y-1"><Label htmlFor={id("secret")}>{local ? `${group.secret} (optional)` : group.secret}</Label><Input id={id("secret")} type="password" autoComplete="new-password" value={secret} onChange={(e) => setSecret(e.target.value)} /></div>
        <div className="sm:col-span-2"><Button type="submit" size="sm" disabled={busy || !name.trim() || (isAi && provider !== "AI_ANTHROPIC" && !model.trim())}>Add link</Button></div>
      </form>
    </div>
  );
}
