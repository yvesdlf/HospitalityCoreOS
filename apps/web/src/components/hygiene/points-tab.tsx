// ---------------------------------------------------------------------------
// Monitoring points: adopted from the country's limits, then the venue's
// own (HAC-001, 0190)
// ---------------------------------------------------------------------------
// A template is a starting point a person confirms, not a legal opinion, so
// every adopted limit shows where it came from until the venue changes it.
// Every change to a limit is in the field audit (who, from what, to what).
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { PermissionGate, useCanWrite } from "@/components/shared/permission-gate";
import {
  addHaccpPoint, adoptLimitTemplate, fetchEquipment, fetchHaccpPoints, fetchLimitTemplates, fetchVenueTemplateCountry,
  saveHaccpPoint, type HaccpPoint, type LimitTemplate, type PointKind,
} from "@/data/haccp-points";

const COUNTRIES: { code: string; label: string }[] = [
  { code: "EU", label: "European Union" },
  { code: "GB", label: "Great Britain" },
  { code: "US", label: "United States" },
];
const KIND_LABEL: Record<PointKind, string> = {
  CHILLER: "Chiller", FREEZER: "Freezer", HOT_HOLDING: "Hot holding", COOKING: "Cooking", REHEATING: "Reheating",
};
const selectClass = "h-8 rounded-md border bg-transparent px-2 text-sm";

function limitText(min: number | null, max: number | null): string {
  if (min !== null && max !== null) return `${min} to ${max} °C`;
  if (max !== null) return `at or below ${max} °C`;
  return `at or above ${min} °C`;
}

function parseLimit(raw: string): number | null | "bad" {
  const t = raw.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : "bad";
}

export function PointsTab() {
  const canWrite = useCanWrite();
  const [points, setPoints] = useState<HaccpPoint[] | null>(null);
  const [templates, setTemplates] = useState<LimitTemplate[]>([]);
  const [equipment, setEquipment] = useState<{ id: string; name: string }[]>([]);
  const [country, setCountry] = useState("EU");
  useEffect(() => { fetchVenueTemplateCountry().then(setCountry).catch(() => undefined); }, []);

  const load = useCallback(() => {
    Promise.all([fetchHaccpPoints(), fetchLimitTemplates(), fetchEquipment()])
      .then(([p, t, e]) => { setPoints(p); setTemplates(t); setEquipment(e); })
      .catch((err) => toast.error("Could not load points", { description: String(err) }));
  }, []);
  useEffect(load, [load]);

  const preview = useMemo(() => templates.filter((t) => t.countryCode === country), [templates, country]);
  const sourceOf = (p: HaccpPoint) => {
    const t = templates.find((x) => x.countryCode === p.templateCountry && x.kind === p.kind);
    if (!t) return null;
    return t.minC === p.minC && t.maxC === p.maxC ? `${p.templateCountry}: ${t.source}` : `Changed from the ${p.templateCountry} template (${limitText(t.minC, t.maxC)})`;
  };

  async function save(p: HaccpPoint, patch: Parameters<typeof saveHaccpPoint>[1]) {
    try { await saveHaccpPoint(p.id, patch); toast.success(`${p.name}: saved`); }
    catch (err) { toast.error("Not saved", { description: err instanceof Error ? err.message : String(err) }); }
    load();
  }

  if (points === null) return null;

  return (
    <div className="space-y-4" data-testid="haccp-points">
      <div className="rounded-lg border p-4">
        <h2 className="text-sm font-medium">Starter points</h2>
        <p className="mb-3 mt-1 max-w-3xl text-sm text-muted-foreground">
          Adds a chiller, freezer, hot-holding, cooking and reheating point with your country's usual
          limits, for any kind you do not already have. Nothing you have set is overwritten. These are
          starting figures to check against your own HACCP plan, not legal advice.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <select aria-label="Country" className={selectClass} value={country} onChange={(e) => setCountry(e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </select>
          <PermissionGate>
            <Button size="sm" onClick={async () => {
              try {
                const n = await adoptLimitTemplate(country);
                toast.success(n === 0 ? "You already have a point of every kind" : `Added ${n} points`);
              } catch (err) {
                toast.error("Not adopted", { description: err instanceof Error ? err.message : String(err) });
              }
              load();
            }}>Adopt starter points</Button>
          </PermissionGate>
        </div>
        <ul className="mt-3 space-y-1 text-xs text-muted-foreground" data-testid="template-preview">
          {preview.map((t) => (
            <li key={t.kind}><span className="font-medium text-foreground">{t.label}</span>: {limitText(t.minC, t.maxC)}. {t.source}</li>
          ))}
        </ul>
      </div>

      {points.length === 0 ? (
        <p className="text-sm text-muted-foreground">No monitoring points yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Point</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Lowest °C</TableHead>
                <TableHead>Highest °C</TableHead>
                <TableHead>Equipment</TableHead>
                <TableHead>Where the limit comes from</TableHead>
                <TableHead>In use</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {points.map((p) => (
                <TableRow key={p.id} className={p.active ? "" : "opacity-60"}>
                  <TableCell>
                    <Input aria-label={`Name of ${p.name}`} defaultValue={p.name} disabled={!canWrite} className="h-8 w-44"
                      onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== p.name) save(p, { name: v }); }} />
                  </TableCell>
                  <TableCell className="text-muted-foreground">{KIND_LABEL[p.kind]}</TableCell>
                  {(["min_c", "max_c"] as const).map((col) => {
                    const current = col === "min_c" ? p.minC : p.maxC;
                    return (
                      <TableCell key={col}>
                        <Input aria-label={`${col === "min_c" ? "Lowest" : "Highest"} limit of ${p.name}`}
                          defaultValue={current ?? ""} disabled={!canWrite} inputMode="decimal" className="h-8 w-20"
                          onBlur={(e) => {
                            const v = parseLimit(e.target.value);
                            if (v === "bad") { toast.error("A limit is a number of degrees"); e.target.value = String(current ?? ""); return; }
                            if (v !== current) save(p, { [col]: v });
                          }} />
                      </TableCell>
                    );
                  })}
                  <TableCell>
                    <select aria-label={`Equipment for ${p.name}`} className={selectClass} disabled={!canWrite}
                      value={p.assetId ?? ""} onChange={(e) => save(p, { asset_id: e.target.value || null })}>
                      <option value="">Not linked</option>
                      {equipment.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                    </select>
                  </TableCell>
                  <TableCell className="max-w-xs whitespace-normal text-xs text-muted-foreground" data-testid="limit-source">
                    {sourceOf(p) ?? "Set by the venue"}
                  </TableCell>
                  <TableCell>
                    <input type="checkbox" aria-label={`${p.name} in use`} checked={p.active} disabled={!canWrite}
                      onChange={(e) => save(p, { active: e.target.checked })} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
      <AddPoint onAdded={load} />
    </div>
  );
}

function AddPoint({ onAdded }: { onAdded: () => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<PointKind>("CHILLER");
  const [min, setMin] = useState("");
  const [max, setMax] = useState("");
  const minV = parseLimit(min), maxV = parseLimit(max);
  const valid = name.trim() !== "" && minV !== "bad" && maxV !== "bad" && (minV !== null || maxV !== null);
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border p-3">
      <Input aria-label="New point name" placeholder="e.g. Pastry fridge" value={name} onChange={(e) => setName(e.target.value)} className="h-8 w-48" />
      <select aria-label="New point kind" className={selectClass} value={kind} onChange={(e) => setKind(e.target.value as PointKind)}>
        {(Object.keys(KIND_LABEL) as PointKind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
      </select>
      <Input aria-label="New point lowest °C" placeholder="lowest °C" value={min} onChange={(e) => setMin(e.target.value)} className="h-8 w-24" />
      <Input aria-label="New point highest °C" placeholder="highest °C" value={max} onChange={(e) => setMax(e.target.value)} className="h-8 w-24" />
      <PermissionGate>
        <Button size="sm" variant="outline" disabled={!valid} onClick={async () => {
          try {
            await addHaccpPoint({ name: name.trim(), kind, minC: minV as number | null, maxC: maxV as number | null });
            setName(""); setMin(""); setMax(""); onAdded();
          } catch (err) {
            toast.error("Not added", { description: err instanceof Error ? err.message : String(err) });
          }
        }}>Add a point</Button>
      </PermissionGate>
    </div>
  );
}
