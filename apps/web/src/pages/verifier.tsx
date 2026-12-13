// ---------------------------------------------------------------------------
// The verifier's queue (VER-002)
// ---------------------------------------------------------------------------
// Flags the rule checks raised on saved records, for a supervisor to accept
// or dismiss. The screen lists records and what was found, never a person:
// no names, no counts per member of staff, no ranking (spec: "flags are about
// the record, not the person"). A flag cannot change the record; accepting
// one means "this needs following up", and the follow-up happens where the
// record lives.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, Loader2, ScanSearch, X } from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusChip } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  decideVerifierFlag, fetchVerifierFlags, fetchVerifierSettings, runVerifier,
  type StoredFlag, type StoredSetting,
} from "@/data/verifier";
import { CHECKS } from "@/engine/verifier";
import { useCanWriteSection } from "@/stores/access-store";
import { VerifierSettingsCard } from "@/components/verifier/settings-card";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

const RECORD_PLACE: Record<StoredFlag["recordTable"], { label: string; to: string }> = {
  haccp_records: { label: "Hygiene record", to: "/hygiene" },
  cooling_logs: { label: "Cooling log", to: "/hygiene" },
  stock_movements: { label: "Stock count", to: "/inventory" },
};

function FlagCard({ flag, canDecide, onDecided }: { flag: StoredFlag; canDecide: boolean; onDecided: () => Promise<void> }) {
  const [reason, setReason] = useState("");
  const place = RECORD_PLACE[flag.recordTable];
  async function decide(outcome: "ACCEPTED" | "DISMISSED") {
    try {
      await decideVerifierFlag(flag.id, outcome, reason);
      await onDecided();
    } catch (err) {
      toast.error("Not recorded", { description: errorText(err) });
    }
  }
  return (
    <li className="rounded-md border p-3 text-sm" data-testid="verifier-flag">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <div className="font-medium">{CHECKS[flag.checkKey]?.label ?? flag.checkKey}</div>
          <p className="mt-0.5">{flag.detail}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            <Link to={place.to} className="underline-offset-2 hover:underline">{place.label}</Link>
            {` · raised ${new Date(flag.raisedAt).toLocaleString()} · ${flag.rulesVersion}`}
          </p>
        </div>
        {flag.outcome && (
          <StatusChip tone={flag.outcome.outcome === "ACCEPTED" ? "warning" : "neutral"}>
            {flag.outcome.outcome === "ACCEPTED" ? "Accepted" : "Dismissed"}
          </StatusChip>
        )}
      </div>
      {flag.outcome ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {flag.outcome.decidedByEmail}, {new Date(flag.outcome.decidedAt).toLocaleString()}
          {flag.outcome.reason ? `: ${flag.outcome.reason}` : ""}
        </p>
      ) : canDecide && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Input aria-label="Reason" placeholder="What you found (needed to dismiss)" className="h-9 w-80"
            value={reason} onChange={(e) => setReason(e.target.value)} />
          <Button size="sm" variant="outline" onClick={() => void decide("ACCEPTED")}>
            <Check className="mr-1 size-4" aria-hidden="true" />Accept
          </Button>
          <Button size="sm" variant="ghost" disabled={!reason.trim()} onClick={() => void decide("DISMISSED")}>
            <X className="mr-1 size-4" aria-hidden="true" />Dismiss
          </Button>
        </div>
      )}
    </li>
  );
}

export function VerifierPage() {
  const canWrite = useCanWriteSection("VERIFIER");
  const [flags, setFlags] = useState<StoredFlag[] | null>(null);
  const [settings, setSettings] = useState<StoredSetting[]>([]);
  const [running, setRunning] = useState(false);

  const load = useCallback(async () => {
    try {
      const [f, s] = await Promise.all([fetchVerifierFlags(), fetchVerifierSettings()]);
      setFlags(f);
      setSettings(s);
    } catch (err) {
      setFlags([]);
      toast.error("The verifier could not be read", { description: errorText(err) });
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run() {
    setRunning(true);
    try {
      const { found, added } = await runVerifier(settings);
      toast.success(found === 0 ? "Nothing found in the last week" : `${added} new flag${added === 1 ? "" : "s"}`,
        { description: found > added ? `${found - added} already flagged before.` : undefined });
      await load();
    } catch (err) {
      toast.error("The checks did not run", { description: errorText(err) });
    } finally {
      setRunning(false);
    }
  }

  const open = (flags ?? []).filter((f) => !f.outcome);
  const decided = (flags ?? []).filter((f) => f.outcome);
  const anyOn = settings.some((s) => s.enabled);

  return (
    <div className="space-y-4">
      <PageHeader title="Verifier"
        description="Rule checks over the week's hygiene records and stock counts. Each flag is a suggestion about a record, for a supervisor to accept or dismiss; it never changes the record.">
        {canWrite && (
          <Button onClick={() => void run()} disabled={running || !anyOn}>
            {running ? <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" /> : <ScanSearch className="mr-1 size-4" aria-hidden="true" />}
            Run the checks
          </Button>
        )}
      </PageHeader>

      {!anyOn && settings.length > 0 && (
        <p className="rounded-md border p-3 text-sm text-muted-foreground">
          Every check is switched off. An owner switches them on below, once staff have been told what is checked
          and the legal review for this country is recorded.
        </p>
      )}

      {flags === null ? <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" /> : (
        <Tabs defaultValue="open">
          <TabsList>
            <TabsTrigger value="open">To review ({open.length})</TabsTrigger>
            <TabsTrigger value="decided">Decided ({decided.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="open">
            {open.length === 0 ? <EmptyState icon={ScanSearch} title="Nothing to review" /> : (
              <ul className="space-y-2" aria-label="Flags to review">
                {open.map((f) => <FlagCard key={f.id} flag={f} canDecide={canWrite} onDecided={load} />)}
              </ul>
            )}
          </TabsContent>
          <TabsContent value="decided">
            {decided.length === 0 ? <EmptyState icon={Check} title="No decisions yet" /> : (
              <ul className="space-y-2" aria-label="Decided flags">
                {decided.map((f) => <FlagCard key={f.id} flag={f} canDecide={false} onDecided={load} />)}
              </ul>
            )}
          </TabsContent>
        </Tabs>
      )}

      <Card><CardContent className="pt-6"><VerifierSettingsCard settings={settings} onSaved={load} /></CardContent></Card>
    </div>
  );
}
