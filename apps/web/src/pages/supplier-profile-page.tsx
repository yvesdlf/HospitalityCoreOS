// ---------------------------------------------------------------------------
// A supplier's profile: who they are, their terms, who to call, their papers
// (SUP-001)
// ---------------------------------------------------------------------------
// Contacts are rows of their own (0216); the primary one is copied onto the
// supplier by the database, which is what orders and the portal read.
// Documents are the certificates an inspector asks for, each with whether it
// still holds today.
// ---------------------------------------------------------------------------

import { RecordDocuments } from "@/components/shared/record-documents";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Star, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { StatusChip, type StatusTone } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addSupplierCertificate, addSupplierContact, deleteSupplierCertificate, deleteSupplierContact,
  fetchSupplierCertificates, fetchSupplierContacts, fetchSuppliers, makePrimaryContact, upsertSupplier,
  type Supplier, type SupplierCertificate, type SupplierContact,
} from "@/data/repository";
import { documentState, type DocumentState } from "@/engine/supplier-documents";
import { venueToday } from "@/lib/today";
import { useCanWriteSection } from "@/stores/access-store";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));
const STATE: Record<DocumentState, { label: string; tone: StatusTone }> = {
  VALID: { label: "Valid", tone: "success" },
  EXPIRING: { label: "Expires within 30 days", tone: "warning" },
  EXPIRED: { label: "Expired", tone: "danger" },
  NO_EXPIRY: { label: "No expiry date recorded", tone: "neutral" },
};
const numOrNull = (s: string) => (s.trim() === "" ? null : Number(s));

export function SupplierProfilePage() {
  const { id } = useParams();
  const canWrite = useCanWriteSection("SUPPLIERS");
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [missing, setMissing] = useState(false);
  const [contacts, setContacts] = useState<SupplierContact[]>([]);
  const [docs, setDocs] = useState<SupplierCertificate[]>([]);
  const [busy, setBusy] = useState(false);
  const [today] = useState(() => venueToday());

  // Terms form
  const [terms, setTerms] = useState({ payment: "", lead: "", minimum: "", status: "ACTIVE" as Supplier["status"], legalName: "", vat: "" });
  // New contact
  const [c, setC] = useState({ name: "", role: "", email: "", phone: "" });
  // New document
  const [d, setD] = useState({ kind: "", reference: "", issued: "", expires: "" });

  async function load() {
    if (!id) return;
    try {
      const [all, cs, certs] = await Promise.all([fetchSuppliers(), fetchSupplierContacts(id), fetchSupplierCertificates()]);
      const s = all.find((x) => x.id === id) ?? null;
      setMissing(!s);
      setSupplier(s);
      if (s) {
        setTerms({
          payment: s.paymentTermsDays?.toString() ?? "", lead: s.leadTimeDays?.toString() ?? "",
          minimum: s.minimumOrderValue ?? "", status: s.status, legalName: s.legalName ?? "", vat: s.vatNumber ?? "",
        });
      }
      setContacts(cs);
      setDocs(certs.filter((x) => x.supplierId === id));
    } catch (err) {
      toast.error("Could not load this supplier", { description: said(err) });
    }
  }
  useEffect(() => { void load(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  async function run(what: string, f: () => Promise<unknown>) {
    setBusy(true);
    try {
      await f();
      toast.success(what);
      await load();
    } catch (err) {
      toast.error(`Could not save: ${what.toLowerCase()}`, { description: said(err) });
    } finally {
      setBusy(false);
    }
  }

  if (missing) {
    return (
      <div>
        <PageHeader title="Supplier not found" description="It may belong to another venue, or have been removed." />
        <Link to="/suppliers" className="text-sm underline underline-offset-4">Back to suppliers</Link>
      </div>
    );
  }
  if (!supplier) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const contactValid = c.name.trim() !== "" && (c.email.trim() !== "" || c.phone.trim() !== "");
  const docValid = d.kind.trim() !== "" && !(d.issued && d.expires && d.expires < d.issued);

  return (
    <div className="space-y-6">
      <PageHeader title={supplier.name} description={supplier.legalName ?? "Supplier profile"}>
        <Button variant="outline" nativeButton={false} render={<Link to="/suppliers" />}>All suppliers</Button>
      </PageHeader>

      <Card>
        <CardHeader><CardTitle>Status and terms</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="sp-status">Status</Label>
            <select id="sp-status" className="h-9 w-full rounded-md border bg-transparent px-3 text-sm" disabled={!canWrite}
              value={terms.status} onChange={(e) => setTerms({ ...terms, status: e.target.value as Supplier["status"] })}>
              <option value="ACTIVE">Active</option>
              <option value="BLOCKED">Blocked: no new orders</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-legal">Legal name</Label>
            <Input id="sp-legal" disabled={!canWrite} value={terms.legalName} onChange={(e) => setTerms({ ...terms, legalName: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-vat">Tax number</Label>
            <Input id="sp-vat" disabled={!canWrite} value={terms.vat} onChange={(e) => setTerms({ ...terms, vat: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-pay">Payment terms (days)</Label>
            <Input id="sp-pay" type="number" min="0" disabled={!canWrite} value={terms.payment} onChange={(e) => setTerms({ ...terms, payment: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-lead">Lead time (days)</Label>
            <Input id="sp-lead" type="number" min="0" disabled={!canWrite} value={terms.lead} onChange={(e) => setTerms({ ...terms, lead: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label htmlFor="sp-min">Minimum order value</Label>
            <Input id="sp-min" inputMode="decimal" disabled={!canWrite} value={terms.minimum} onChange={(e) => setTerms({ ...terms, minimum: e.target.value })} />
          </div>
          {canWrite && (
            <div className="sm:col-span-3">
              <Button disabled={busy} onClick={() => void run("Terms saved", () => upsertSupplier({
                ...supplier, status: terms.status, legalName: terms.legalName.trim() || null, vatNumber: terms.vat.trim() || null,
                paymentTermsDays: numOrNull(terms.payment), leadTimeDays: numOrNull(terms.lead),
                minimumOrderValue: terms.minimum.trim() || null,
              }))}>Save terms</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Contacts</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {contacts.length === 0 ? (
            <p className="text-sm text-muted-foreground">No contacts yet.</p>
          ) : (
            <ul className="divide-y rounded-md border" aria-label="Contacts">
              {contacts.map((x) => (
                <li key={x.id} className="flex flex-wrap items-center gap-3 p-3 text-sm" data-testid="supplier-contact">
                  <span className="font-medium">{x.name}</span>
                  {x.role && <span className="text-muted-foreground">{x.role}</span>}
                  {x.email && <a className="underline underline-offset-4" href={`mailto:${x.email}`}>{x.email}</a>}
                  {x.phone && <a className="underline underline-offset-4" href={`tel:${x.phone}`}>{x.phone}</a>}
                  {x.isPrimary && <StatusChip tone="info">Primary</StatusChip>}
                  {canWrite && (
                    <span className="ml-auto flex gap-1">
                      {!x.isPrimary && (
                        <Button size="sm" variant="ghost" disabled={busy}
                          onClick={() => void run(`${x.name} is now the primary contact`, () => makePrimaryContact(supplier.id, x.id))}>
                          <Star className="size-4" /> Make primary
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" disabled={busy}
                        onClick={() => void run("Contact removed", () => deleteSupplierContact(x.id))}>
                        <Trash2 className="size-4" /><span className="sr-only">Remove {x.name}</span>
                      </Button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          {canWrite && (
            <div className="grid gap-3 sm:grid-cols-5">
              <Input aria-label="Contact name" placeholder="Name" value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} />
              <Input aria-label="Contact role" placeholder="Role, e.g. Accounts" value={c.role} onChange={(e) => setC({ ...c, role: e.target.value })} />
              <Input aria-label="Contact email" type="email" placeholder="Email" value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} />
              <Input aria-label="Contact phone" placeholder="Phone" value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} />
              <Button disabled={!contactValid || busy} onClick={() => void run("Contact added", async () => {
                await addSupplierContact({
                  supplierId: supplier.id, name: c.name.trim(), role: c.role.trim() || null,
                  email: c.email.trim() || null, phone: c.phone.trim() || null,
                  // The first contact is the primary one until somebody says otherwise.
                  isPrimary: contacts.length === 0,
                });
                setC({ name: "", role: "", email: "", phone: "" });
              })}>Add contact</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Documents</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          {docs.length === 0 ? (
            <p className="text-sm text-muted-foreground">No documents recorded.</p>
          ) : (
            <ul className="divide-y rounded-md border" aria-label="Documents">
              {docs.map((x) => {
                const st = STATE[documentState(x.expiresOn, today)];
                return (
                  <li key={x.id} className="flex flex-wrap items-center gap-3 p-3 text-sm" data-testid="supplier-document">
                    <span className="font-medium">{x.kind}</span>
                    {x.reference && <span className="text-muted-foreground">{x.reference}</span>}
                    <span className="text-muted-foreground">
                      {x.issuedOn ? `issued ${x.issuedOn}` : ""}{x.expiresOn ? ` · expires ${x.expiresOn}` : ""}
                    </span>
                    <StatusChip tone={st.tone}>{st.label}</StatusChip>
                    {canWrite && (
                      <Button size="sm" variant="ghost" className="ml-auto" disabled={busy}
                        onClick={() => void run("Document removed", () => deleteSupplierCertificate(x.id))}>
                        <Trash2 className="size-4" /><span className="sr-only">Remove {x.kind}</span>
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {canWrite && (
            <div className="grid gap-3 sm:grid-cols-5">
              <Input aria-label="Document" placeholder="e.g. HACCP certificate" value={d.kind} onChange={(e) => setD({ ...d, kind: e.target.value })} />
              <Input aria-label="Reference" placeholder="Reference" value={d.reference} onChange={(e) => setD({ ...d, reference: e.target.value })} />
              <Input aria-label="Issued on" type="date" value={d.issued} onChange={(e) => setD({ ...d, issued: e.target.value })} />
              <Input aria-label="Expires on" type="date" value={d.expires} onChange={(e) => setD({ ...d, expires: e.target.value })} />
              <Button disabled={!docValid || busy} onClick={() => void run("Document recorded", async () => {
                await addSupplierCertificate({
                  supplierId: supplier.id, kind: d.kind.trim(), reference: d.reference.trim() || null,
                  issuedOn: d.issued || null, expiresOn: d.expires || null,
                });
                setD({ kind: "", reference: "", issued: "", expires: "" });
              })}>Add document</Button>
            </div>
          )}
        </CardContent>
      </Card>

      <RecordDocuments parentType="SUPPLIER" parentId={supplier.id} canWrite={canWrite} />
    </div>
  );
}
