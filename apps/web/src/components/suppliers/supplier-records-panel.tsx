// The suppliers the venue has a record for, each opening onto its profile
// (SUP-001). The "Suppliers" tab beside it groups the catalogue by the names
// on products; this lists the records orders and invoices are raised against.

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";

import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchSuppliers, upsertSupplier, type Supplier } from "@/data/repository";
import { useCanWriteSection } from "@/stores/access-store";

const TONE = { ACTIVE: "success", BLOCKED: "danger", ARCHIVED: "neutral" } as const;
const LABEL = { ACTIVE: "Active", BLOCKED: "Blocked", ARCHIVED: "Archived" } as const;

export function SupplierRecordsPanel() {
  const canWrite = useCanWriteSection("SUPPLIERS");
  const [rows, setRows] = useState<Supplier[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function load() {
    try {
      setRows(await fetchSuppliers());
    } catch (err) {
      toast.error("Could not load suppliers", { description: err instanceof Error ? err.message : String(err) });
      setRows([]);
    }
  }
  useEffect(() => { void load(); }, []);

  async function add() {
    setBusy(true);
    try {
      await upsertSupplier({ name: name.trim() });
      setName("");
      await load();
    } catch (err) {
      toast.error("Could not add the supplier", { description: err instanceof Error ? err.message : String(err) });
    } finally {
      setBusy(false);
    }
  }

  if (!rows) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="space-y-4">
      {canWrite && (
        <div className="flex max-w-md gap-2">
          <Input aria-label="New supplier name" placeholder="New supplier name" value={name} onChange={(e) => setName(e.target.value)} />
          <Button disabled={busy || name.trim() === ""} onClick={() => void add()}>Add supplier</Button>
        </div>
      )}
      <ul className="divide-y rounded-md border" aria-label="Supplier records">
        {rows.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-3 p-3 text-sm" data-testid="supplier-record">
            <Link to={`/suppliers/${s.id}`} className="font-medium underline-offset-4 hover:underline">{s.name}</Link>
            <span className="text-muted-foreground">{s.contactName ?? "No contact"}</span>
            {s.paymentTermsDays != null && <span className="text-muted-foreground">{s.paymentTermsDays} days to pay</span>}
            <StatusChip tone={TONE[s.status]} className="ml-auto">{LABEL[s.status]}</StatusChip>
          </li>
        ))}
      </ul>
    </div>
  );
}
