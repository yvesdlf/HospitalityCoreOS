// ---------------------------------------------------------------------------
// What has changed in this venue
// ---------------------------------------------------------------------------
// The per-record history (0126, `edit-history-panel.tsx`) answers "who changed
// this price". This answers the question people actually arrive with, which is
// the other way round: something is wrong this week, what moved?
//
// It is honest about two things it would be easy to overstate.
//
//   It is not every edit in the venue. `field_changes` admits one section at a
//   time — WRITE on the section that guards writing the audited table — so an
//   owner sees all of it and somebody holding only Administration sees access
//   grants and venue parameters. The list says so rather than looking
//   complete, because a trail that looks complete and is not is worse than no
//   trail: it is used to rule things out.
//
//   It is not every field. The registry records what a person enters, not what
//   the engine derives from it — a price edit is one line, not the six
//   rewrites the cascade performs behind it. The footnote says that too, since
//   somebody looking for a cost change will otherwise conclude nothing
//   happened.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Link } from "react-router-dom";
import { Download, History, Loader2, Pencil, PlusCircle, Search, ShieldOff, Trash2 } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { fieldLabel, Value } from "@/components/shared/edit-history-panel";
import {
  exportVenueEditHistory, fetchAuditedTables, fetchVenueEditHistory, type VenueEditHistoryEntry,
} from "@/data/edit-history";
import {
  AUDIT_CSV_HEADERS, auditCsvRows, auditDateBounds, WHO_NONE, type AuditFilter,
} from "@/engine/audit-search";
import { datedFilename, downloadCsv, toCsv } from "@/lib/csv";

/** What the record is, in the venue's words rather than the schema's. */
const WHAT: Record<string, string> = {
  products: "Product",
  recipes: "Recipe",
  sub_recipes: "Preparation",
  menus: "Menu",
  menu_items: "Menu line",
  suppliers: "Supplier",
  employees: "Person",
  employee_private: "Personal details",
  organizations: "Venue parameters",
  member_access: "Access grant",
  approval_policies: "Approval threshold",
};

/*
 * Only where a detail route exists and takes the record's own id. Everything
 * else is left as plain text: a link that lands on a list and leaves somebody
 * to find the row themselves is worse than no link, because they will believe
 * they have been taken to it.
 */
const ROUTE: Record<string, (id: string) => string> = {
  products: (id) => `/products/${id}`,
  recipes: (id) => `/recipes/${id}`,
  sub_recipes: (id) => `/sub-recipes/${id}`,
};

export function VenueChangesPanel() {
  const [rows, setRows] = useState<VenueEditHistoryEntry[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // What is typed, and what was last searched for. The list and the export
  // both follow `applied`, so a half-typed filter never changes what the
  // file holds without the list showing it first.
  const [draft, setDraft] = useState<AuditFilter>({});
  const [applied, setApplied] = useState<AuditFilter>({});
  const [tables, setTables] = useState<string[]>([]);
  const [exporting, setExporting] = useState(false);
  const filtered = Object.values(applied).some((v) => v);

  useEffect(() => {
    fetchAuditedTables()
      .then((t) => setTables([...t].sort((a, b) => (WHAT[a] ?? a).localeCompare(WHAT[b] ?? b))))
      .catch(() => setTables([]));
  }, []);

  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const found = await fetchVenueEditHistory({ ...applied, limit: 200 });
        if (live) { setRows(found); setProblem(null); }
      } catch (err) {
        if (live) {
          setRows([]);
          setProblem(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [applied]);

  function search() {
    try {
      auditDateBounds(draft.from, draft.to);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : String(err));
      return;
    }
    setRows(null);
    setApplied({ ...draft });
  }

  async function download() {
    setExporting(true);
    try {
      const { rows: all, capped } = await exportVenueEditHistory(applied);
      const csv = toCsv(AUDIT_CSV_HEADERS, auditCsvRows(all, (t) => WHAT[t] ?? t, fieldLabel));
      downloadCsv(datedFilename("audit-trail"), csv);
      if (capped) {
        toast.warning(`The file holds the ${all.length.toLocaleString()} most recent matching edits and stops there.`, {
          description: "Narrow the dates to export the rest.",
        });
      } else {
        toast.success(`${all.length.toLocaleString()} edits exported`);
      }
    } catch (err) {
      toast.error("The export could not be read", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setExporting(false);
    }
  }

  const set = <K extends keyof AuditFilter>(k: K, v: AuditFilter[K]) =>
    setDraft((d) => ({ ...d, [k]: v || undefined }));

  return (
    <div className="space-y-3">
      <form
        className="flex flex-wrap items-end gap-3"
        aria-label="Search the history"
        onSubmit={(e) => { e.preventDefault(); search(); }}
      >
        <label className="space-y-1 text-xs">
          <span className="block text-muted-foreground">Record type</span>
          <select className="block h-9 rounded-md border bg-background px-2 text-sm" value={draft.table ?? ""}
            onChange={(e) => set("table", e.target.value)}>
            <option value="">Any</option>
            {tables.map((t) => <option key={t} value={t}>{WHAT[t] ?? t}</option>)}
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="block text-muted-foreground">Action</span>
          <select className="block h-9 rounded-md border bg-background px-2 text-sm" value={draft.action ?? ""}
            onChange={(e) => set("action", e.target.value as AuditFilter["action"])}>
            <option value="">Any</option>
            <option value="INSERT">Created</option>
            <option value="UPDATE">Changed</option>
            <option value="DELETE">Deleted</option>
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="block text-muted-foreground">Who</span>
          <Input className="h-9 w-48" placeholder="Part of an email" value={draft.who === WHO_NONE ? "" : (draft.who ?? "")}
            disabled={draft.who === WHO_NONE} onChange={(e) => set("who", e.target.value)} />
        </label>
        <label className="flex h-9 items-center gap-1.5 text-xs">
          <input type="checkbox" checked={draft.who === WHO_NONE}
            onChange={(e) => set("who", e.target.checked ? WHO_NONE : undefined)} />
          No sign-in recorded
        </label>
        <label className="space-y-1 text-xs">
          <span className="block text-muted-foreground">From</span>
          <Input type="date" className="h-9" value={draft.from ?? ""} onChange={(e) => set("from", e.target.value)} />
        </label>
        <label className="space-y-1 text-xs">
          <span className="block text-muted-foreground">To</span>
          <Input type="date" className="h-9" value={draft.to ?? ""} onChange={(e) => set("to", e.target.value)} />
        </label>
        <Button type="submit" size="sm"><Search className="mr-1 size-4" aria-hidden="true" />Search</Button>
        {filtered && (
          <Button type="button" size="sm" variant="ghost" onClick={() => { setDraft({}); setRows(null); setApplied({}); }}>
            Clear
          </Button>
        )}
        <Button type="button" size="sm" variant="outline" className="ml-auto" disabled={exporting || !rows?.length}
          onClick={() => void download()}>
          {exporting ? <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" /> : <Download className="mr-1 size-4" aria-hidden="true" />}
          Download CSV
        </Button>
      </form>

      {rows === null ? (
        <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Reading the venue's history…
        </div>
      ) : problem ? (
        <div role="alert" className="rounded-lg border border-border bg-muted/30 p-4">
          <h3 className="text-sm font-medium">The history could not be read</h3>
          <p className="mt-1 text-sm text-muted-foreground">{problem}</p>
        </div>
      ) : rows.length === 0 ? (
        filtered ? (
          <EmptyState icon={History} title="Nothing matches">
            No edit you can see matches these filters. The history only covers
            the sections you can write, so an edit elsewhere would not show here
            either.
          </EmptyState>
        ) : (
          <EmptyState icon={History} title="No edits recorded yet">
            Every change to a price, a yield, an approval threshold or somebody's
            access records itself here. Nothing you can see has been changed yet —
            the list only covers the sections you can write.
          </EmptyState>
        )
      ) : (
        <>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>When</TableHead>
                <TableHead>Record</TableHead>
                <TableHead>What</TableHead>
                <TableHead>From</TableHead>
                <TableHead>To</TableHead>
                <TableHead>Who</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => {
                const route = r.tableName in ROUTE ? ROUTE[r.tableName] : null;
                return (
                  <TableRow key={r.id}>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                      {new Date(r.changedAt).toLocaleString()}
                    </TableCell>
                    <TableCell className="text-sm">
                      {/* Not for a deleted row: the route would land on a
                          redirect, and offering a link to something that is gone
                          is a worse answer than the plain name. */}
                      {route && r.action !== "DELETE" ? (
                        <Link to={route(r.recordId)} className="underline-offset-2 hover:underline">
                          {WHAT[r.tableName] ?? r.tableName}
                        </Link>
                      ) : (
                        (WHAT[r.tableName] ?? r.tableName)
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {r.action === "INSERT" && (
                        <span className="inline-flex items-center gap-1.5">
                          <PlusCircle className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          Created
                        </span>
                      )}
                      {r.action === "DELETE" && (
                        <span className="inline-flex items-center gap-1.5">
                          <Trash2 className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          Deleted
                        </span>
                      )}
                      {r.action === "UPDATE" && (
                        <span className="inline-flex items-center gap-1.5">
                          <Pencil className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          {fieldLabel(r.tableName, r.fieldName ?? "")}
                        </span>
                      )}
                    </TableCell>
                    {r.action !== "UPDATE" ? (
                      <TableCell colSpan={2} className="text-sm text-muted-foreground">
                        —
                      </TableCell>
                    ) : r.valuesWithheld ? (
                      <TableCell colSpan={2} className="text-sm">
                        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                          <ShieldOff className="size-3.5" aria-hidden="true" />
                          Changed. The values are not recorded here.
                        </span>
                      </TableCell>
                    ) : (
                      <>
                        <TableCell className="text-sm"><Value raw={r.oldValue} /></TableCell>
                        <TableCell className="text-sm"><Value raw={r.newValue} /></TableCell>
                      </>
                    )}
                    <TableCell className="text-sm">
                      {r.changedByEmail ?? (
                        <Badge variant="outline" className="font-normal">
                          no sign-in recorded
                        </Badge>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>

          <p className="text-xs text-muted-foreground">
            The {rows.length < 200 ? rows.length : "200 most recent"} {filtered ? "matching " : ""}edits you are
            entitled to see; the download holds every match. One line per field, and only the fields a person
            enters, not the figures the costing engine derives from them. Append-only: nothing here can be
            changed or removed.
          </p>
        </>
      )}
    </div>
  );
}
