// ---------------------------------------------------------------------------
// Administration > Connections: keys for Power BI and Tableau (INS-009)
// ---------------------------------------------------------------------------
// Only the appointed connection administrator sees this (0282, 0291): a
// reporting key reads the venue's takings with nobody signed in.
//
// The secret is shown once, straight after it is made, and the screen says
// so. It is never stored in the browser. Afterwards only its last four
// characters identify it. A lost key is revoked and a new one made, because
// there is nothing to look it up from.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { BarChart3, Copy } from "lucide-react";
import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuthStore } from "@/stores/auth-store";
import { amConnectionAdministrator } from "@/data/integrations";
import { biFeedBase, createBiKey, fetchBiCalls, fetchBiKeys, revokeBiKey, type BiCall, type BiDataset, type BiKey } from "@/data/bi-keys";
import { addDays, venueToday } from "@/lib/today";

const DATASETS: { code: BiDataset; label: string; path: string }[] = [
  { code: "SALES", label: "Takings by day, unit and channel", path: "sales" },
  { code: "COST_OF_GOODS", label: "Cost of goods and waste by day and unit", path: "cost-of-goods" },
];
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString() : "never");

export function ReportingKeys() {
  const org = useAuthStore((s) => s.activeOrg);
  const [appointed, setAppointed] = useState<boolean | null>(null);
  const [keys, setKeys] = useState<BiKey[]>([]);
  const [calls, setCalls] = useState<BiCall[]>([]);
  const [name, setName] = useState("");
  const [picked, setPicked] = useState<BiDataset[]>(["SALES"]);
  const [expires, setExpires] = useState(() => addDays(venueToday(), 365));
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const mine = await amConnectionAdministrator(org.id);
      setAppointed(mine);
      if (mine) {
        const [k, c] = await Promise.all([fetchBiKeys(), fetchBiCalls()]);
        setKeys(k); setCalls(c);
      }
    } catch (e) { toast.error("Could not load the reporting keys", { description: said(e) }); }
  }, [org]);
  useEffect(() => { void load(); }, [load]);

  if (appointed !== true) return null;

  async function make() {
    if (!org) return;
    setBusy(true);
    try {
      setSecret(await createBiKey(org.id, name, picked, expires || null));
      setName("");
      await load();
    } catch (e) { toast.error("The key was not made", { description: said(e) }); }
    finally { setBusy(false); }
  }

  async function revoke(k: BiKey) {
    const reason = window.prompt(`Why is "${k.name}" being revoked? Any tool using it stops at its next refresh.`);
    if (reason === null) return;
    try { await revokeBiKey(k.id, reason); toast.success(`"${k.name}" revoked`); await load(); }
    catch (e) { toast.error("The key was not revoked", { description: said(e) }); }
  }

  const nameOf = (id: string | null) => keys.find((k) => k.id === id)?.name ?? "unknown key";
  const today = venueToday();

  return (
    <section className="space-y-4 rounded-lg border p-4" aria-labelledby="reporting-keys-title" data-testid="reporting-keys">
      <div className="space-y-1">
        <h3 id="reporting-keys-title" className="flex items-center gap-2 font-medium">
          <BarChart3 className="size-4" aria-hidden="true" />Reporting tools: Power BI and Tableau
        </h3>
        <p className="text-sm text-muted-foreground">
          A key lets a reporting tool read the figures you choose, with nobody signed in. Pay, labour cost and
          profit are not offered, because every read of pay has to be traceable to a person.
        </p>
      </div>

      {secret && (
        <div className="space-y-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3" role="status">
          <p className="text-sm font-medium">Copy this key now. It will not be shown again.</p>
          <div className="flex gap-2">
            <Input readOnly value={secret} aria-label="The new key" className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
            <Button type="button" variant="outline" onClick={() => { void navigator.clipboard.writeText(secret); toast.success("Copied"); }}>
              <Copy className="size-4" aria-hidden="true" />Copy
            </Button>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => setSecret(null)}>I have stored it</Button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
        <div className="space-y-1">
          <Label htmlFor="bi-name">What will use it</Label>
          <Input id="bi-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Finance Power BI workspace" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bi-expires">Stops working after</Label>
          <Input id="bi-expires" type="date" value={expires} min={addDays(today, 1)} onChange={(e) => setExpires(e.target.value)} />
        </div>
      </div>
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">What it may read</legend>
        {DATASETS.map((d) => (
          <label key={d.code} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={picked.includes(d.code)}
              onChange={(e) => setPicked((p) => (e.target.checked ? [...p, d.code] : p.filter((x) => x !== d.code)))} />
            {d.label}
          </label>
        ))}
      </fieldset>
      <Button type="button" onClick={() => void make()} disabled={busy || !name.trim() || picked.length === 0}>Make a key</Button>

      <details className="text-sm">
        <summary className="cursor-pointer font-medium">How to connect a tool</summary>
        <div className="mt-2 space-y-2 text-muted-foreground">
          <p>Each figure has its own address. Add <code>?from=YYYY-MM-DD&amp;to=YYYY-MM-DD</code>, up to 366 days at a time, and <code>&amp;format=csv</code> for a CSV file.</p>
          <ul className="list-disc pl-5 font-mono text-xs">
            {DATASETS.map((d) => <li key={d.code}>{biFeedBase}/{d.path}</li>)}
          </ul>
          <p>Send the key in the header <code>Authorization: Bearer &lt;key&gt;</code>. A key in the address is refused, because addresses end up in logs.</p>
          <p><strong>Power BI:</strong> Get data, then Blank query, then Advanced editor:</p>
          <pre className="overflow-x-auto rounded bg-muted p-2 text-xs">{`Json.Document(Web.Contents("${biFeedBase}", [
  RelativePath = "sales",
  Query = [from = "2026-01-01", to = "2026-12-31"],
  Headers = [Authorization = "Bearer " & BiKey]
]))[rows]`}</pre>
          <p>Keep the key in a parameter named BiKey. Set the source's credentials to Anonymous. The fixed address with RelativePath is what lets scheduled refresh accept it.</p>
          <p><strong>Tableau:</strong> use the REST API Connector from Tableau Exchange (Tableau 2023.3 or later), with Bearer authentication and the address above.</p>
        </div>
      </details>

      <div className="space-y-2">
        <h4 className="text-sm font-medium">Keys</h4>
        {keys.length === 0 && <p className="text-sm text-muted-foreground">No keys yet.</p>}
        <ul className="divide-y rounded-md border">
          {keys.map((k) => {
            const expired = k.expiresOn !== null && k.expiresOn < today;
            return (
              <li key={k.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                <span className="font-medium">{k.name}</span>
                <span className="font-mono text-xs text-muted-foreground">…{k.hint}</span>
                {k.revokedAt ? <StatusChip tone="neutral">Revoked</StatusChip>
                  : expired ? <StatusChip tone="warning">Expired</StatusChip>
                  : <StatusChip tone="success">Working</StatusChip>}
                <span className="text-xs text-muted-foreground">
                  {k.datasets.map((d) => DATASETS.find((x) => x.code === d)?.path ?? d).join(", ")}
                  {" · "}made by {k.createdByEmail ?? "unknown"} {when(k.createdAt)}
                  {" · "}last used {when(k.lastUsedAt)}
                  {k.expiresOn && ` · until ${k.expiresOn}`}
                  {k.revokedAt && ` · revoked by ${k.revokedByEmail ?? "unknown"} ${when(k.revokedAt)}: ${k.revokedReason}`}
                </span>
                {!k.revokedAt && <Button type="button" variant="outline" size="sm" className="ml-auto" onClick={() => void revoke(k)}>Revoke</Button>}
              </li>
            );
          })}
        </ul>
      </div>

      {calls.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer font-medium">Recent reads ({calls.length})</summary>
          <ul className="mt-2 space-y-1 text-xs">
            {calls.map((c) => (
              <li key={c.id}>
                {when(c.calledAt)} · {nameOf(c.keyId)} · {c.dataset ?? "?"} {c.fromDate} to {c.toDate} ·{" "}
                {c.refused ? <span className="text-destructive">refused: {c.refused}</span>
                  : `${c.rowCount} rows${c.truncated ? ", cut short" : ""}`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
