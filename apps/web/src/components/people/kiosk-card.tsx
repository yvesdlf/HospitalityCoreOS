// ---------------------------------------------------------------------------
// Setting up the clock-in kiosk (PPL-004, 0270)
// ---------------------------------------------------------------------------
// Open /kiosk on the tablet, signed in as a manager. Set people's PINs here,
// or they set their own in the staff portal. Turn photos on only if buddy
// punching is a real problem: a face kept for no reason is personal data
// kept for no reason, and they are deleted after the keep period anyway.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PermissionGate } from "@/components/shared/permission-gate";
import { fetchKioskPinStatus, fetchKioskSettings, saveKioskSettings, setKioskPin, type KioskSettings } from "@/data/people";

const said = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function KioskCard({ people }: { people: { id: string; name: string }[] }) {
  const [settings, setSettings] = useState<KioskSettings>({ requirePhoto: false, photoKeepDays: 30 });
  const [pins, setPins] = useState<Map<string, { lockedUntil: string | null; setAt: string }>>(new Map());
  const [who, setWho] = useState("");
  const [pin, setPin] = useState("");

  const load = useCallback(async () => {
    setSettings(await fetchKioskSettings().catch(() => ({ requirePhoto: false, photoKeepDays: 30 })));
    setPins(await fetchKioskPinStatus().catch(() => new Map()));
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<void>, ok: string) {
    try { await fn(); toast.success(ok); await load(); } catch (err) { toast.error("Not saved", { description: said(err) }); }
  }

  const withPin = people.filter((p) => pins.has(p.id)).length;
  const locked = people.filter((p) => pins.get(p.id)?.lockedUntil);

  return (
    <Card data-testid="kiosk-card">
      <CardHeader className="pb-2"><CardTitle className="text-base">Clock-in kiosk</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-muted-foreground">
          Open <a className="underline" href="/kiosk">/kiosk</a> on the tablet, signed in as a manager. Staff punch with their employee number and the PIN HR gives them once onboarding is done; they cannot set their own.
          {" "}{withPin} of {people.length} have a PIN.
        </p>
        {locked.length > 0 && (
          <p className="text-status-warning">Locked out after wrong PINs: {locked.map((p) => p.name).join(", ")}. Setting a new PIN unlocks them.</p>
        )}
        <PermissionGate>
          <div className="flex flex-wrap items-end gap-2">
            <select aria-label="Person" className="rounded-md border bg-background px-2 py-1" value={who} onChange={(e) => setWho(e.target.value)}>
              <option value="">Set a PIN for…</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}{pins.has(p.id) ? " (has one)" : ""}</option>)}
            </select>
            <Input aria-label="New PIN" type="password" inputMode="numeric" maxLength={6} value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="w-28" placeholder="4–6 digits" />
            <Button variant="outline" disabled={!who || pin.length < 4}
              onClick={() => void run(async () => { await setKioskPin(who, pin); setPin(""); setWho(""); }, "PIN set")}>Set PIN</Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 border-t pt-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={settings.requirePhoto}
                onChange={(e) => void run(() => saveKioskSettings({ ...settings, requirePhoto: e.target.checked }), "Saved")} />
              Take a photo with each punch
            </label>
            {settings.requirePhoto && (
              <label className="flex items-center gap-2">Keep photos for
                <Input aria-label="Photo keep days" type="number" min={1} max={365} className="w-20" defaultValue={settings.photoKeepDays}
                  onBlur={(e) => void run(() => saveKioskSettings({ ...settings, photoKeepDays: Number(e.target.value) }), "Saved")} />
                days
              </label>
            )}
          </div>
        </PermissionGate>
      </CardContent>
    </Card>
  );
}
