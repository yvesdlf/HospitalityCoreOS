// ---------------------------------------------------------------------------
// Webhooks (INT-002)
// ---------------------------------------------------------------------------
// Another system is told when an order is approved, a delivery is booked in,
// or stock falls below its reorder point. Each request is signed with the
// endpoint's own secret, so the receiver can tell it came from here:
//   X-HCOS-Signature: sha256=HMAC-SHA256(secret, "<X-HCOS-Timestamp>.<body>")
// The secret is shown only on request, to an administrator.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  WEBHOOK_EVENTS, addWebhookEndpoint, deleteWebhookEndpoint, fetchWebhookDeliveries, fetchWebhookEndpoints,
  revealWebhookSecret, setWebhookEndpointActive, type WebhookDelivery, type WebhookEndpoint,
} from "@/data/webhooks";
import { useLocaleStore } from "@/stores/locale-store";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const TONE = { SENT: "success", PENDING: "info", FAILED: "danger" } as const;

export function WebhooksPanel() {
  const locale = useLocaleStore((s) => s.locale);
  const [endpoints, setEndpoints] = useState<WebhookEndpoint[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [secrets, setSecrets] = useState<Record<string, string>>({});
  const [url, setUrl] = useState("");
  const [description, setDescription] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      const [e, d] = await Promise.all([fetchWebhookEndpoints(), fetchWebhookDeliveries()]);
      setEndpoints(e);
      setDeliveries(d);
    } catch (err) {
      toast.error("Could not load webhooks", { description: said(err) });
    }
  }
  useEffect(() => { void load(); }, []);

  async function run(done: string, f: () => Promise<unknown>) {
    setBusy(true);
    try {
      await f();
      toast.success(done);
      await load();
    } catch (err) {
      toast.error("That did not save", { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  const valid = /^https:\/\/\S+$/.test(url.trim()) && events.length > 0;
  const endpointUrl = new Map(endpoints.map((e) => [e.id, e.url]));

  return (
    <div className="space-y-6">
      <p className="text-sm text-muted-foreground">
        Tell another system when something happens here. Each request carries an{" "}
        <code>X-HCOS-Signature</code> header: <code>sha256=</code> and the HMAC-SHA256 of the{" "}
        <code>X-HCOS-Timestamp</code>, a full stop and the body, keyed with the endpoint's secret.
        Reject a request whose signature does not match or whose timestamp is old.
      </p>

      <div className="grid gap-3 rounded-lg border p-4" data-testid="webhook-form">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="wh-url">Address (https only)</Label>
            <Input id="wh-url" placeholder="https://" value={url} onChange={(e) => setUrl(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="wh-desc">What it is for</Label>
            <Input id="wh-desc" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </div>
        <fieldset className="flex flex-wrap gap-4 text-sm">
          <legend className="mb-1 text-sm font-medium">Tell it when</legend>
          {WEBHOOK_EVENTS.map((ev) => (
            <label key={ev.code} className="flex items-center gap-2">
              <input type="checkbox" checked={events.includes(ev.code)}
                onChange={(e) => setEvents((x) => e.target.checked ? [...x, ev.code] : x.filter((c) => c !== ev.code))} />
              {ev.label}
            </label>
          ))}
        </fieldset>
        <div>
          <Button disabled={!valid || busy} onClick={() => void run("Webhook added", async () => {
            await addWebhookEndpoint({ url: url.trim(), events, description: description.trim() || null });
            setUrl(""); setDescription(""); setEvents([]);
          })}>Add webhook</Button>
        </div>
      </div>

      {endpoints.length === 0 ? (
        <p className="text-sm text-muted-foreground" data-testid="no-webhooks">No webhooks yet.</p>
      ) : (
        <ul className="divide-y rounded-md border" aria-label="Webhooks">
          {endpoints.map((e) => (
            <li key={e.id} className="space-y-2 p-3 text-sm" data-testid="webhook-endpoint">
              <div className="flex flex-wrap items-center gap-3">
                <span className="font-mono">{e.url}</span>
                {e.description && <span className="text-muted-foreground">{e.description}</span>}
                <StatusChip tone={e.active ? "success" : "neutral"}>{e.active ? "On" : "Paused"}</StatusChip>
                <span className="ml-auto flex gap-1">
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => void revealWebhookSecret(e.id)
                      .then((s) => setSecrets((x) => ({ ...x, [e.id]: s })))
                      .catch((err) => toast.error("Could not read the secret", { description: said(err) }))}>
                    Show secret
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => void run(e.active ? "Paused" : "Turned on", () => setWebhookEndpointActive(e.id, !e.active))}>
                    {e.active ? "Pause" : "Turn on"}
                  </Button>
                  <Button size="sm" variant="ghost" disabled={busy}
                    onClick={() => void run("Webhook removed", () => deleteWebhookEndpoint(e.id))}>Remove</Button>
                </span>
              </div>
              <p className="text-muted-foreground">
                {e.events.map((c) => WEBHOOK_EVENTS.find((x) => x.code === c)?.label ?? c).join(" · ")}
              </p>
              {secrets[e.id] && (
                <p className="break-all font-mono text-xs" data-testid="webhook-secret">{secrets[e.id]}</p>
              )}
            </li>
          ))}
        </ul>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-medium">Recent deliveries</h3>
        {deliveries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing sent yet.</p>
        ) : (
          <table className="w-full text-sm" aria-label="Webhook deliveries">
            <thead>
              <tr className="border-b text-left">
                <th className="p-2">When</th><th className="p-2">Event</th><th className="p-2">To</th>
                <th className="p-2">State</th><th className="p-2">Tries</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id} className="border-b" data-testid="webhook-delivery">
                  <td className="p-2 whitespace-nowrap">{new Date(d.createdAt).toLocaleString(locale)}</td>
                  <td className="p-2">{d.event}</td>
                  <td className="p-2 font-mono text-xs">{endpointUrl.get(d.endpointId) ?? "—"}</td>
                  <td className="p-2">
                    <StatusChip tone={TONE[d.status]}>{d.status === "SENT" ? "Sent" : d.status === "FAILED" ? "Gave up" : "Waiting"}</StatusChip>
                    {d.lastError && <span className="ml-2 text-xs text-muted-foreground">{d.lastError}</span>}
                  </td>
                  <td className="p-2 tabular-nums">{d.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
