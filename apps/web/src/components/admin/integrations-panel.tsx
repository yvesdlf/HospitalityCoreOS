// ---------------------------------------------------------------------------
// Connections (INT-001)
// ---------------------------------------------------------------------------
// What this venue is connected to, when each last worked, and what it could
// not bring in. A failed item stays on this screen until somebody tries it
// again or lets it go with a reason; nothing disappears by itself.
//
// The till-file connection is run from here with a file. A live connection
// (Simphony, INT-003) is run by the scheduler with its stored credential,
// which this screen can set and never show.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addConnection, connectionHasSecret, fetchConnections, fetchDeadLetters, fetchRuns, resolveDeadLetter,
  runSimphonyNow, runFeedNow, setConnectionActive, setConnectionSecret, supabaseRunLog,
  type Connection, type DeadLetter, type IntegrationRun, type Provider,
} from "@/data/integrations";
import { importTakings } from "@/data/purchasing";
import { runAdapter } from "@/engine/integration-runner";
import { tillTakingsAdapter } from "@/engine/adapters/till-takings";
import { parseCsv } from "@/lib/csv";
import { readTakingsFile } from "@/lib/takings-file";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const RUN_TONE = { SUCCEEDED: "success", PARTIAL: "warning", FAILED: "danger", RUNNING: "info" } as const;
const PROVIDERS: { code: Provider; label: string }[] = [
  { code: "TILL_FILE", label: "Till export file" },
  { code: "SIMPHONY", label: "Oracle Simphony" },
  { code: "WEATHER_METNO", label: "Weather forecast (MET Norway)" },
  { code: "EVENTS_ICS", label: "Events calendar (.ics feed)" },
];
const FEED_SETTINGS: Partial<Record<Provider, { key: string; label: string }[]>> = {
  WEATHER_METNO: [
    { key: "lat", label: "Latitude (e.g. 25.2048)" },
    { key: "lon", label: "Longitude (e.g. 55.2708)" },
  ],
  EVENTS_ICS: [{ key: "url", label: "Calendar address (https, .ics)" }],
};
const isFeed = (p: Provider) => p === "WEATHER_METNO" || p === "EVENTS_ICS";
const numberIn = (v: string | undefined, max: number) => v != null && v.trim() !== "" && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max;
/** Settings a Simphony connection needs. None is secret; the password is set separately. */
const SIMPHONY_SETTINGS = [
  { key: "auth_host", label: "Authentication server (https)" },
  { key: "host", label: "Application server (https)" },
  { key: "org", label: "Organisation short name" },
  { key: "client_id", label: "Client ID" },
  { key: "username", label: "API account username" },
  { key: "loc_ref", label: "Location reference" },
];

function when(iso: string | null) {
  return iso ? new Date(iso).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "never";
}

export function IntegrationsPanel() {
  const [connections, setConnections] = useState<Connection[]>([]);
  const [runs, setRuns] = useState<IntegrationRun[]>([]);
  const [letters, setLetters] = useState<DeadLetter[]>([]);
  const [secretSet, setSecretSet] = useState<Record<string, boolean>>({});
  const [provider, setProvider] = useState<Provider>("TILL_FILE");
  const [name, setName] = useState("");
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [secretDraft, setSecretDraft] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const fileFor = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function load() {
    try {
      const [c, r, d] = await Promise.all([fetchConnections(), fetchRuns(), fetchDeadLetters()]);
      setConnections(c);
      setRuns(r);
      setLetters(d);
      const live = c.filter((x) => x.provider === "SIMPHONY");
      const has = await Promise.all(live.map((x) => connectionHasSecret(x.id)));
      setSecretSet(Object.fromEntries(live.map((x, i) => [x.id, has[i]])));
    } catch (err) {
      toast.error("Could not load connections", { description: said(err) });
    }
  }
  useEffect(() => { void load(); }, []);

  async function act(done: string, f: () => Promise<unknown>) {
    setBusy(true);
    try {
      await f();
      toast.success(done);
      await load();
    } catch (err) {
      toast.error("That did not work", { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  async function runTillFile(connection: Connection, file: File) {
    const read = readTakingsFile(parseCsv(await file.text()));
    if (read.problems.length > 0) {
      toast.error("That file cannot be read", { description: read.problems.join("; ") });
      return;
    }
    await act("Run finished", async () => {
      const adapter = tillTakingsAdapter({
        pullRows: async () => read.rows,
        importDay: async (day) => {
          try {
            const r = await importTakings(`${file.name} (${day.date})`, day.rows);
            if (r.status !== "APPLIED") throw new Error(r.refusal ?? "the day was refused");
          } catch (err) {
            // The same day's rows were already brought in by hand from the
            // same file: that is done, not failed.
            if (/already imported/.test(said(err))) return;
            throw err;
          }
        },
      });
      const s = await runAdapter(adapter, supabaseRunLog(connection.id));
      toast.message(`${s.applied} days applied, ${s.skipped} already there, ${s.parked} could not be`);
    });
  }

  const nameOf = new Map(connections.map((c) => [c.id, c.name]));
  const open = letters.filter((l) => l.status === "OPEN" || l.status === "QUEUED");
  const needed = provider === "SIMPHONY" ? SIMPHONY_SETTINGS : FEED_SETTINGS[provider] ?? [];
  const valid = name.trim().length > 0 && needed.every((s) => (settings[s.key] ?? "").trim().length > 0)
    && (provider !== "SIMPHONY"
      || ["auth_host", "host"].every((k) => /^https:\/\/\S+$/.test((settings[k] ?? "").trim())))
    && (provider !== "WEATHER_METNO" || (numberIn(settings.lat, 90) && numberIn(settings.lon, 180)))
    && (provider !== "EVENTS_ICS" || /^https:\/\/\S+$/.test((settings.url ?? "").trim()));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        What this venue brings in from other systems. Each item is brought in once, however many times it is
        sent; anything that cannot be stays listed below until somebody decides what to do with it.
      </p>

      <input ref={fileInput} type="file" accept=".csv,text/csv" className="sr-only" aria-label="Till export file"
        onChange={(e) => {
          const f = e.target.files?.[0];
          const c = connections.find((x) => x.id === fileFor.current);
          e.target.value = "";
          if (f && c) void runTillFile(c, f);
        }} />

      <div className="grid gap-3 rounded-lg border p-4" data-testid="connection-form">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="ic-provider">Connects to</Label>
            <select id="ic-provider" className="h-9 w-full rounded-md border bg-background px-2 text-sm"
              value={provider} onChange={(e) => setProvider(e.target.value as Provider)}>
              {PROVIDERS.map((p) => <option key={p.code} value={p.code}>{p.label}</option>)}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="ic-name">Name</Label>
            <Input id="ic-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {needed.map((s) => (
            <div key={s.key} className="space-y-1">
              <Label htmlFor={`ic-${s.key}`}>{s.label}</Label>
              <Input id={`ic-${s.key}`} value={settings[s.key] ?? ""}
                onChange={(e) => setSettings((x) => ({ ...x, [s.key]: e.target.value }))} />
            </div>
          ))}
        </div>
        {provider === "WEATHER_METNO" && (
          <p className="text-xs text-muted-foreground" data-testid="weather-terms">
            Forecasts come from MET Norway, free for commercial use under CC BY 4.0 and credited wherever they
            are shown. The venue's coordinates are sent to MET Norway, cut to four decimals (about ten metres).
          </p>
        )}
        {provider === "EVENTS_ICS" && (
          <p className="text-xs text-muted-foreground">
            Any public calendar feed: the city's, a stadium's, a conference centre's. Events land in the
            forecast's known events; ones typed in by hand are never changed.
          </p>
        )}
        {provider === "SIMPHONY" && (
          <p className="text-xs text-muted-foreground">
            The API account's password is set on the connection after it is added, and is never shown again.
          </p>
        )}
        <div>
          <Button disabled={!valid || busy} onClick={() => void act("Connection added", async () => {
            const kept: Record<string, string | number> = Object.fromEntries(needed.map((s) => [s.key, (settings[s.key] ?? "").trim()]));
            if (provider === "WEATHER_METNO") { kept.lat = Number(kept.lat); kept.lon = Number(kept.lon); }
            await addConnection({ provider, name: name.trim(), settings: kept });
            setName(""); setSettings({});
          })}>Add connection</Button>
        </div>
      </div>

      {connections.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="no-connections">No connections yet.</p>
      ) : (
        <ul className="divide-y rounded-md border" aria-label="Connections">
          {connections.map((c) => (
            <li key={c.id} className="space-y-2 p-3 text-sm" data-testid="connection">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-medium">{c.name}</span>
                <span className="text-muted-foreground">{PROVIDERS.find((p) => p.code === c.provider)?.label ?? c.provider}</span>
                {!c.active ? <StatusChip tone="neutral">Off</StatusChip>
                  : c.stale ? <StatusChip tone="warning">Not worked recently</StatusChip>
                  : <StatusChip tone="success">Up to date</StatusChip>}
                {c.openLetters > 0 && <StatusChip tone="danger">{c.openLetters} not brought in</StatusChip>}
                <span className="ml-auto flex gap-1">
                  {c.provider === "SIMPHONY" && c.active && (
                    <Button size="sm" variant="outline" disabled={busy || !secretSet[c.id]}
                      title={secretSet[c.id] ? undefined : "Set the password first"}
                      onClick={() => void act("Run finished", async () => {
                        const r = await runSimphonyNow(c.id);
                        toast.message(r);
                      })}>
                      Run now
                    </Button>
                  )}
                  {isFeed(c.provider) && c.active && (
                    <Button size="sm" variant="outline" disabled={busy}
                      onClick={() => void act("Run finished", async () => {
                        const r = await runFeedNow(c.id);
                        toast.message(r);
                      })}>
                      Run now
                    </Button>
                  )}
                  {c.provider === "TILL_FILE" && c.active && (
                    <Button size="sm" variant="outline" disabled={busy}
                      onClick={() => { fileFor.current = c.id; fileInput.current?.click(); }}>
                      Run with a file
                    </Button>
                  )}
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => void act(c.active ? "Switched off" : "Switched on", () => setConnectionActive(c.id, !c.active))}>
                    {c.active ? "Switch off" : "Switch on"}
                  </Button>
                </span>
              </div>
              <p className="text-muted-foreground">Last worked: {when(c.lastSuccessAt)}</p>
              {c.provider === "SIMPHONY" && (
                <div className="flex flex-wrap items-end gap-2">
                  <span className="text-xs text-muted-foreground" data-testid="secret-state">
                    {secretSet[c.id] ? "Password set." : "No password set."}
                  </span>
                  <Input type="password" autoComplete="new-password" className="h-8 w-56"
                    aria-label={`New password for ${c.name}`} value={secretDraft[c.id] ?? ""}
                    onChange={(e) => setSecretDraft((x) => ({ ...x, [c.id]: e.target.value }))} />
                  <Button size="sm" variant="outline" disabled={busy || !(secretDraft[c.id] ?? "")}
                    onClick={() => void act("Password saved", async () => {
                      await setConnectionSecret(c.id, secretDraft[c.id]);
                      setSecretDraft((x) => ({ ...x, [c.id]: "" }));
                    })}>
                    {secretSet[c.id] ? "Replace password" : "Set password"}
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Not brought in</h3>
        {open.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="no-letters">Nothing is waiting.</p>
        ) : (
          <ul className="divide-y rounded-md border" aria-label="Not brought in">
            {open.map((l) => (
              <li key={l.id} className="space-y-2 p-3 text-sm" data-testid="dead-letter">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="font-mono text-xs">{l.key}</span>
                  <span className="text-muted-foreground">{nameOf.get(l.connectionId)}</span>
                  {l.status === "QUEUED"
                    ? <StatusChip tone="info">Will be tried on the next run</StatusChip>
                    : <StatusChip tone="danger">{l.attempts === 1 ? "1 attempt" : `${l.attempts} attempts`}</StatusChip>}
                </div>
                <p className="text-status-danger">{l.error}</p>
                {l.status === "OPEN" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" variant="outline" disabled={busy}
                      onClick={() => void act("It will be tried on the next run", () => resolveDeadLetter(l.id, "REQUEUE"))}>
                      Try again
                    </Button>
                    <Input className="h-8 w-64" placeholder="Why let it go" aria-label={`Why let ${l.key} go`}
                      value={notes[l.id] ?? ""} onChange={(e) => setNotes((x) => ({ ...x, [l.id]: e.target.value }))} />
                    <Button size="sm" variant="ghost" disabled={busy || !(notes[l.id] ?? "").trim()}
                      onClick={() => void act("Let go", () => resolveDeadLetter(l.id, "DISMISS", notes[l.id]))}>
                      Let go
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Recent runs</h3>
        {runs.length === 0 ? (
          <p className="text-sm text-muted-foreground">No runs yet.</p>
        ) : (
          <ul className="divide-y rounded-md border text-sm" aria-label="Recent runs">
            {runs.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-3 p-2" data-testid="integration-run">
                <StatusChip tone={RUN_TONE[r.status]}>{r.status.toLowerCase()}</StatusChip>
                <span>{nameOf.get(r.connectionId)}</span>
                <span className="text-muted-foreground">{when(r.startedAt)} · {r.startedBy}</span>
                <span className="tabular-nums" data-testid="run-counts">
                  {r.applied} applied · {r.duplicate} already there · {r.dead} not brought in
                </span>
                {r.retryOf && <span className="text-xs text-muted-foreground">retry</span>}
                {r.error && <span className="w-full text-status-danger">{r.error}</span>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
