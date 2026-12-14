// ---------------------------------------------------------------------------
// Checklists (NOT-005): build a form, fill it in, read past runs
// ---------------------------------------------------------------------------
// Opening and closing checks, line checks, room inspections. The questions
// are versioned by the database (0102): editing a form never changes what a
// past run asked. A photo or signature answer is a picture attached to the
// run (0223), never the word "done".
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { ArrowDown, ArrowUp, ClipboardCheck, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SignaturePad } from "@/components/shared/signature-pad";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  answerChecklistItem, completeChecklistRun, fetchChecklistForms, fetchChecklistRun, fetchRecentRuns,
  saveChecklistForm, startChecklistRun, type ChecklistForm, type ChecklistRun,
} from "@/data/checklists";
import { uploadAttachments } from "@/data/operations";
import {
  ITEM_TYPES, TYPE_LABELS, checkItems, makeKey, type ChecklistItem, type ItemType,
} from "@/engine/checklist-items";
import { useCanWriteSection } from "@/stores/access-store";

const selectClass = "h-9 w-full rounded-md border bg-transparent px-2 text-sm";
const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ChecklistsPage() {
  const canWrite = useCanWriteSection("HYGIENE");
  const [forms, setForms] = useState<ChecklistForm[]>([]);
  const [runs, setRuns] = useState<ChecklistRun[]>([]);
  const [editing, setEditing] = useState<ChecklistForm | "new" | null>(null);
  const [runId, setRunId] = useState<string | null>(null);
  const [tab, setTab] = useState("fill");

  const load = useCallback(async () => {
    try {
      const [f, r] = await Promise.all([fetchChecklistForms(), fetchRecentRuns()]);
      setForms(f);
      setRuns(r);
    } catch (err) {
      toast.error("Could not load checklists", { description: said(err) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  return (
    <div>
      <PageHeader
        title="Checklists"
        description="Opening and closing checks, line checks, inspections. A photograph or a signature is the picture itself, kept with the run."
      >
        {canWrite && (
          <Button onClick={() => { setEditing("new"); setTab("forms"); }}>
            <Plus aria-hidden="true" /> New checklist
          </Button>
        )}
      </PageHeader>

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList>
          <TabsTrigger value="fill">Fill in</TabsTrigger>
          <TabsTrigger value="forms">Forms ({forms.length})</TabsTrigger>
          <TabsTrigger value="past">Past runs</TabsTrigger>
        </TabsList>

        <TabsContent value="fill" className="mt-4">
          {runId ? (
            <RunView runId={runId} canWrite={canWrite} onClose={() => { setRunId(null); void load(); }} />
          ) : forms.filter((f) => f.active).length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No checklists yet">
              Build one under Forms: a question per line, each a yes or no, a temperature, a photograph or a signature.
            </EmptyState>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {forms.filter((f) => f.active).map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <div className="font-medium">{f.title}</div>
                    <div className="text-xs text-muted-foreground">{f.items.length} questions · version {f.version}</div>
                  </div>
                  {canWrite && (
                    <Button size="sm" onClick={async () => {
                      try { setRunId(await startChecklistRun(f.id)); } catch (err) {
                        toast.error("Could not start it", { description: said(err) });
                      }
                    }}>Start</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="forms" className="mt-4 space-y-4">
          {editing ? (
            <FormBuilder
              form={editing === "new" ? null : editing}
              onDone={() => { setEditing(null); void load(); }}
            />
          ) : (
            <ul className="space-y-2">
              {forms.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded-lg border p-3">
                  <div>
                    <div className="font-medium">{f.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {f.items.map((i) => TYPE_LABELS[i.type] ?? i.type).join(" · ")}
                    </div>
                  </div>
                  {canWrite && <Button size="sm" variant="outline" onClick={() => setEditing(f)}>Edit</Button>}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>

        <TabsContent value="past" className="mt-4">
          <ul className="space-y-2" data-testid="past-runs">
            {runs.map((r) => (
              <li key={r.id} className="flex items-center justify-between rounded-lg border p-3 text-sm">
                <span>
                  <span className="font-medium">{r.title ?? "Checklist"}</span> · version {r.formVersion} ·{" "}
                  {new Date(r.startedAt).toLocaleString("en-GB")}
                </span>
                <span className={r.passed === false ? "text-status-danger" : "text-muted-foreground"}>
                  {r.status === "OPEN" ? "Open" : r.status === "COMPLETED"
                    ? `${r.passed ? "Passed" : "Failed"}${r.scorePercent !== null ? `, ${r.scorePercent}%` : ""}`
                    : "Abandoned"}
                </span>
              </li>
            ))}
            {runs.length === 0 && <li className="text-sm text-muted-foreground">Nothing filled in yet.</li>}
          </ul>
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── The builder ─────────────────────────────────────────────────────────────

function FormBuilder({ form, onDone }: { form: ChecklistForm | null; onDone: () => void }) {
  const [title, setTitle] = useState(form?.title ?? "");
  const [items, setItems] = useState<ChecklistItem[]>(form?.items ?? []);
  const [busy, setBusy] = useState(false);
  const problems = [...(title.trim() ? [] : ["The checklist needs a name."]), ...checkItems(items)];

  function patch(i: number, p: Partial<ChecklistItem>) {
    setItems((xs) => xs.map((x, j) => (j === i ? { ...x, ...p } : x)));
  }
  function move(i: number, by: -1 | 1) {
    setItems((xs) => {
      const j = i + by;
      if (j < 0 || j >= xs.length) return xs;
      const n = [...xs];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });
  }

  return (
    <Card data-testid="checklist-builder">
      <CardHeader>
        <CardTitle className="text-base">{form ? `Edit ${form.title}` : "New checklist"}</CardTitle>
        {form && (
          <p className="text-sm text-muted-foreground">
            Saving makes version {form.version + 1}. Runs already done keep the questions they were asked.
          </p>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="max-w-md">
          <Label htmlFor="cl-title">Name</Label>
          <Input id="cl-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Closing check" />
        </div>
        <ol className="space-y-3">
          {items.map((it, i) => (
            <li key={it.key} className="space-y-2 rounded-md border p-3" data-testid="builder-item">
              <div className="flex items-end gap-2">
                <div className="flex-1">
                  <Label htmlFor={`q-${i}`} className="text-xs">Question {i + 1}</Label>
                  <Input id={`q-${i}`} value={it.label} onChange={(e) => patch(i, { label: e.target.value })} />
                </div>
                <div className="w-44">
                  <Label htmlFor={`t-${i}`} className="text-xs">Answered with</Label>
                  <select id={`t-${i}`} className={selectClass} value={it.type}
                    onChange={(e) => patch(i, { type: e.target.value as ItemType })}>
                    {ITEM_TYPES.map((t) => <option key={t} value={t}>{TYPE_LABELS[t]}</option>)}
                  </select>
                </div>
                <Button size="icon" variant="ghost" aria-label={`Move question ${i + 1} up`} onClick={() => move(i, -1)}><ArrowUp className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={`Move question ${i + 1} down`} onClick={() => move(i, 1)}><ArrowDown className="size-4" /></Button>
                <Button size="icon" variant="ghost" aria-label={`Remove question ${i + 1}`}
                  onClick={() => setItems((xs) => xs.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
              </div>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                {(it.type === "temperature" || it.type === "number") && (
                  <>
                    <div className="w-28">
                      <Label htmlFor={`min-${i}`} className="text-xs">Lowest allowed</Label>
                      <Input id={`min-${i}`} type="number" step="any" value={it.min ?? ""}
                        onChange={(e) => patch(i, { min: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                    <div className="w-28">
                      <Label htmlFor={`max-${i}`} className="text-xs">Highest allowed</Label>
                      <Input id={`max-${i}`} type="number" step="any" value={it.max ?? ""}
                        onChange={(e) => patch(i, { max: e.target.value === "" ? null : Number(e.target.value) })} />
                    </div>
                  </>
                )}
                {it.type === "choice" && (
                  <div className="flex-1">
                    <Label htmlFor={`o-${i}`} className="text-xs">Options, separated by commas</Label>
                    <Input id={`o-${i}`} value={(it.options ?? []).join(", ")}
                      onChange={(e) => patch(i, { options: e.target.value.split(",").map((s) => s.trim()) })} />
                  </div>
                )}
                <label className="flex items-center gap-2 pb-2">
                  <input type="checkbox" checked={!!it.required} onChange={(e) => patch(i, { required: e.target.checked })} />
                  Must be answered
                </label>
                <label className="flex items-center gap-2 pb-2">
                  <input type="checkbox" checked={!!it.raises_request} onChange={(e) => patch(i, { raises_request: e.target.checked })} />
                  A fail raises a request
                </label>
              </div>
            </li>
          ))}
        </ol>
        <Button variant="outline" onClick={() => setItems((xs) => [
          ...xs, { key: makeKey(`question ${xs.length + 1}`, xs.map((x) => x.key)), label: "", type: "yes_no", required: true },
        ])}>
          <Plus aria-hidden="true" /> Add question
        </Button>
        {problems.length > 0 && (
          <ul className="list-disc pl-5 text-sm text-status-danger" data-testid="builder-problems">
            {problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}
        <div className="flex gap-2">
          <Button variant="outline" onClick={onDone} disabled={busy}>Cancel</Button>
          <Button disabled={busy || problems.length > 0} onClick={async () => {
            setBusy(true);
            try {
              const clean = items.map((it) => ({
                ...it,
                options: it.type === "choice" ? (it.options ?? []).filter(Boolean) : undefined,
                min: it.type === "number" || it.type === "temperature" ? it.min ?? null : undefined,
                max: it.type === "number" || it.type === "temperature" ? it.max ?? null : undefined,
              }));
              await saveChecklistForm(form?.id ?? null, { title, category: form?.category ?? null, items: clean });
              toast.success("Checklist saved");
              onDone();
            } catch (err) {
              toast.error("Could not save the checklist", { description: said(err) });
            } finally {
              setBusy(false);
            }
          }}>Save checklist</Button>
        </div>
      </CardContent>
    </Card>
  );
}

// ── Filling one in ──────────────────────────────────────────────────────────

function RunView({ runId, canWrite, onClose }: { runId: string; canWrite: boolean; onClose: () => void }) {
  const [run, setRun] = useState<ChecklistRun | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { setRun(await fetchChecklistRun(runId)); } catch (err) {
      toast.error("Could not load the run", { description: said(err) });
    }
  }, [runId]);
  useEffect(() => { void load(); }, [load]);

  async function answer(key: string, value: string) {
    if (!run) return;
    setBusy(true);
    try {
      await answerChecklistItem(run.id, key, value, key in run.answers);
      await load();
    } catch (err) {
      toast.error("That answer was not kept", { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  async function picture(key: string, file: File) {
    if (!run) return;
    setBusy(true);
    try {
      const [att] = await uploadAttachments("CHECKLIST_RUN", run.id, [{ file, durationSeconds: null, caption: key }]);
      await answerChecklistItem(run.id, key, att.id, key in run.answers);
      await load();
    } catch (err) {
      toast.error("The picture was not kept", { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!run) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const open = run.status === "OPEN" && canWrite;

  return (
    <Card data-testid="checklist-run">
      <CardHeader>
        <CardTitle className="text-base">{run.title ?? "Checklist"} · version {run.formVersion}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <ol className="space-y-3">
          {run.items.map((it, i) => {
            const a = run.answers[it.key];
            return (
              <li key={it.key} className="rounded-md border p-3" data-testid="run-item">
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{i + 1}. {it.label}{it.required ? " *" : ""}</span>
                  {a?.passed === true && <span className="text-xs text-status-success">Answered</span>}
                  {a?.passed === false && <span className="text-xs text-status-danger">Out of range</span>}
                </div>
                {it.type === "yes_no" && (
                  <div className="flex gap-2">
                    {["Yes", "No"].map((v) => (
                      <Button key={v} size="sm" disabled={!open || busy}
                        variant={a?.value?.toLowerCase() === v.toLowerCase() ? "default" : "outline"}
                        onClick={() => void answer(it.key, v)}>{v}</Button>
                    ))}
                  </div>
                )}
                {(it.type === "temperature" || it.type === "number" || it.type === "text") && (
                  <form className="flex gap-2" onSubmit={(e) => {
                    e.preventDefault();
                    const v = String(new FormData(e.currentTarget).get("v") ?? "").trim();
                    if (v) void answer(it.key, v);
                  }}>
                    <Input name="v" aria-label={it.label} defaultValue={a?.value ?? ""} disabled={!open || busy}
                      type={it.type === "text" ? "text" : "number"} step="any" className="max-w-40" />
                    <Button size="sm" variant="outline" type="submit" disabled={!open || busy}>Save</Button>
                    {it.type === "temperature" && (it.min != null || it.max != null) && (
                      <span className="self-center text-xs text-muted-foreground">
                        {it.min != null ? `at least ${it.min} °C` : ""}{it.min != null && it.max != null ? ", " : ""}
                        {it.max != null ? `at most ${it.max} °C` : ""}
                      </span>
                    )}
                  </form>
                )}
                {it.type === "choice" && (
                  <select aria-label={it.label} className={`${selectClass} max-w-60`} disabled={!open || busy}
                    value={a?.value ?? ""} onChange={(e) => e.target.value && void answer(it.key, e.target.value)}>
                    <option value="">Choose…</option>
                    {(it.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                )}
                {it.type === "photo" && (a ? (
                  <p className="text-xs text-muted-foreground">Photograph kept with this run.</p>
                ) : (
                  <Input type="file" accept="image/*" capture="environment" aria-label={it.label} disabled={!open || busy}
                    onChange={(e) => { const f = e.target.files?.[0]; if (f) void picture(it.key, f); }} />
                ))}
                {it.type === "signature" && (a ? (
                  <p className="text-xs text-muted-foreground">Signed.</p>
                ) : (
                  <SignaturePad label={it.label} disabled={!open || busy} onDone={(f) => picture(it.key, f)} />
                ))}
              </li>
            );
          })}
        </ol>
        <div className="flex gap-2">
          <Button variant="outline" onClick={onClose}>Back</Button>
          {open && (
            <Button disabled={busy} onClick={async () => {
              setBusy(true);
              try {
                const passed = await completeChecklistRun(run.id);
                toast.success(passed ? "Checklist complete: everything passed" : "Checklist complete, with failures",
                  { description: passed ? undefined : "Anything marked to raise a request has raised one." });
                onClose();
              } catch (err) {
                toast.error("Not finished yet", { description: said(err) });
              } finally {
                setBusy(false);
              }
            }}>Complete</Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
