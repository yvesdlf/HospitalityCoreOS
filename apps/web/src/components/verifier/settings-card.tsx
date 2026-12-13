// ---------------------------------------------------------------------------
// The owner's settings for the verifier's checks (VER-003)
// ---------------------------------------------------------------------------
// Each check on or off, and its one threshold. Owner only, and the database
// says so (0203): the controls here are disabled for anybody else so the
// refusal is visible before it is tried. Every change is in the field audit,
// shown under Settings > Changes, with who made it and when.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { saveVerifierSetting, type StoredSetting } from "@/data/verifier";
import { CHECKS } from "@/engine/verifier";
import { useAuthStore } from "@/stores/auth-store";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function SettingRow({ s, isOwner, onSaved }: { s: StoredSetting; isOwner: boolean; onSaved: () => Promise<void> }) {
  const [enabled, setEnabled] = useState(s.enabled);
  const [threshold, setThreshold] = useState(String(s.threshold));
  useEffect(() => { setEnabled(s.enabled); setThreshold(String(s.threshold)); }, [s.enabled, s.threshold]);
  const meta = CHECKS[s.checkKey];
  const changed = enabled !== s.enabled || Number(threshold) !== s.threshold;
  const usesThreshold = meta.threshold !== "Not used";

  async function save() {
    try {
      await saveVerifierSetting(s.id, enabled, Number(threshold));
      toast.success("Saved");
      await onSaved();
    } catch (err) {
      toast.error("Not saved", { description: errorText(err) });
    }
  }

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 border-b py-2 last:border-b-0" data-testid={`setting-${s.checkKey}`}>
      <div className="min-w-64 flex-1">
        <div className="text-sm font-medium">{meta.label}</div>
        <div className="text-xs text-muted-foreground">
          {meta.about === "HACCP" ? "Hygiene records" : "Stock counts"}
          {s.updatedByEmail ? ` · last changed by ${s.updatedByEmail}, ${new Date(s.updatedAt).toLocaleString()}` : ""}
        </div>
      </div>
      {usesThreshold && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          {meta.threshold}
          <Input aria-label={`Threshold for ${meta.label}`} type="number" min={0} className="h-8 w-24"
            value={threshold} disabled={!isOwner} onChange={(e) => setThreshold(e.target.value)} />
        </label>
      )}
      <Switch aria-label={`Switch on: ${meta.label}`} checked={enabled} disabled={!isOwner} onCheckedChange={(v) => setEnabled(Boolean(v))} />
      <Button size="sm" variant="outline" disabled={!isOwner || !changed || threshold.trim() === "" || Number(threshold) < 0} onClick={() => void save()}>
        Save
      </Button>
    </li>
  );
}

export function VerifierSettingsCard({ settings, onSaved }: { settings: StoredSetting[]; onSaved: () => Promise<void> }) {
  const isOwner = useAuthStore((st) => st.activeOrg?.role === "OWNER");
  return (
    <section aria-label="Verifier checks">
      <h2 className="text-base font-semibold">Which checks run</h2>
      <p className="mb-2 text-sm text-muted-foreground">
        {isOwner
          ? "Switch a check on only once staff have been told what is checked and the legal review for this country is recorded."
          : "Only an owner of this venue changes these."}
      </p>
      <ul>{settings.map((s) => <SettingRow key={s.id} s={s} isOwner={isOwner} onSaved={onSaved} />)}</ul>
    </section>
  );
}
