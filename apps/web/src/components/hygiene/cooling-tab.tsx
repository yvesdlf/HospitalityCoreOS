// ---------------------------------------------------------------------------
// Cooling logs: each batch, the next reading, and how long until it is due
// ---------------------------------------------------------------------------
// The countdown is the prompt: a batch going overdue turns red in place, at
// the top. Whether it is overdue, and whether finishing it is a breach, is
// the database's call (0185), so the screen and the record cannot disagree.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Snowflake, Timer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PermissionGate } from "@/components/shared/permission-gate";
import { fetchCooling, finishCooling, recordCoolingReading, startCooling, type CoolingBatch } from "@/data/cooling";
import { dueIn, STAGE_LABEL } from "@/engine/cooling";

function errorText(err: unknown) { return err instanceof Error ? err.message : String(err); }

export function CoolingTab() {
  const [batches, setBatches] = useState<CoolingBatch[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [product, setProduct] = useState("");
  const [startTemp, setStartTemp] = useState("");

  const load = useCallback(() => {
    fetchCooling().then(setBatches).catch((err) => toast.error("Could not load cooling logs", { description: errorText(err) }));
  }, []);
  useEffect(load, [load]);
  // The clock moves, so the countdown and the overdue state do too.
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); load(); }, 60_000);
    return () => clearInterval(t);
  }, [load]);

  const open = batches.filter((b) => !b.finishedAt)
    .sort((a, b) => Number(b.overdue) - Number(a.overdue) || (a.nextDueAt ?? "").localeCompare(b.nextDueAt ?? ""));
  const done = batches.filter((b) => b.finishedAt).slice(0, 10);

  return (
    <div className="space-y-4" data-testid="cooling">
      <PermissionGate>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-sm font-medium"><Snowflake className="size-4" />Start cooling a batch</CardTitle>
          </CardHeader>
          <CardContent>
            <form className="flex flex-wrap items-end gap-3" onSubmit={async (e) => {
              e.preventDefault();
              try {
                await startCooling(product.trim(), Number(startTemp));
                setProduct(""); setStartTemp("");
                toast.success("Cooling started", { description: "The first reading is due at the venue's first-stage limit." });
                load();
              } catch (err) { toast.error("Not started", { description: errorText(err) }); }
            }}>
              <div className="space-y-1">
                <Label htmlFor="cool-product">What is cooling</Label>
                <Input id="cool-product" value={product} onChange={(e) => setProduct(e.target.value)} className="w-64" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cool-start">Starting °C</Label>
                <Input id="cool-start" type="number" step="0.1" value={startTemp} onChange={(e) => setStartTemp(e.target.value)} className="w-28" />
              </div>
              <Button type="submit" size="sm" disabled={!product.trim() || startTemp === ""}>Start</Button>
            </form>
          </CardContent>
        </Card>
      </PermissionGate>

      {open.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">Nothing is cooling.</p>
      ) : (
        <ul className="space-y-3">
          {open.map((b) => <OpenBatch key={b.id} batch={b} now={now} onChange={load} />)}
        </ul>
      )}

      {done.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-medium">Finished</h3>
          <ul className="space-y-1 text-sm">
            {done.map((b) => (
              <li key={b.id} data-testid="cooling-finished">
                <span className="font-medium">{b.product}</span>{" · "}
                {b.breach ? (
                  <span className="text-status-danger">breach: {b.breachDetail}{b.correctiveAction && <> · {b.correctiveAction}</>}</span>
                ) : <span className="text-status-success">within limits</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function OpenBatch({ batch: b, now, onChange }: { batch: CoolingBatch; now: number; onChange: () => void }) {
  const [temp, setTemp] = useState("");
  const [finishing, setFinishing] = useState(false);
  const [action, setAction] = useState("");
  const due = dueIn(b.nextDueAt, now);

  return (
    <li className={`rounded-lg border p-3 ${b.overdue || b.breach ? "border-status-danger/50 bg-status-danger-soft" : ""}`}
      data-testid="cooling-open">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <span className="font-medium">{b.product}</span>
          <span className="ml-2 text-xs text-muted-foreground">
            from {b.startTemperature} °C at {b.startedAt.slice(11, 16)}
            {b.lastTemperature !== null && <> · last {b.lastTemperature} °C</>}
            {b.startedBy && <> · {b.startedBy}</>}
          </span>
        </div>
        {b.nextStage && due && (
          <span className={`flex items-center gap-1 text-sm font-medium ${due.late ? "text-status-danger" : ""}`}>
            <Timer className="size-4" aria-hidden="true" />{STAGE_LABEL[b.nextStage]} {due.text}
          </span>
        )}
      </div>
      {b.breach && b.breachDetail && <p className="mt-1 text-xs text-status-danger">{b.breachDetail}</p>}
      <PermissionGate>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          {b.nextStage && (
            <form className="flex items-end gap-2" onSubmit={async (e) => {
              e.preventDefault();
              try {
                await recordCoolingReading(b.id, b.nextStage!, Number(temp));
                setTemp(""); onChange();
              } catch (err) { toast.error("Reading not saved", { description: errorText(err) }); }
            }}>
              <div className="space-y-1">
                <Label htmlFor={`t-${b.id}`} className="text-xs">{STAGE_LABEL[b.nextStage]} °C</Label>
                <Input id={`t-${b.id}`} type="number" step="0.1" value={temp} onChange={(e) => setTemp(e.target.value)} className="h-8 w-24" />
              </div>
              <Button type="submit" size="sm" variant="outline" disabled={temp === ""}>Record</Button>
            </form>
          )}
          {!finishing ? (
            <Button size="sm" variant="ghost" onClick={() => setFinishing(true)}>Finish</Button>
          ) : (
            <form className="flex flex-1 flex-wrap items-end gap-2" onSubmit={async (e) => {
              e.preventDefault();
              try {
                await finishCooling(b.id, action.trim() || null);
                onChange();
              } catch (err) { toast.error("Not finished", { description: errorText(err) }); }
            }}>
              <div className="min-w-64 flex-1 space-y-1">
                <Label htmlFor={`a-${b.id}`} className="text-xs">
                  What was done (needed if it missed a stage or did not get cold enough)
                </Label>
                <Textarea id={`a-${b.id}`} rows={1} value={action} onChange={(e) => setAction(e.target.value)} />
              </div>
              <Button type="submit" size="sm">Finish cooling</Button>
            </form>
          )}
        </div>
      </PermissionGate>
    </li>
  );
}
