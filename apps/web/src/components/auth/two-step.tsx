// ---------------------------------------------------------------------------
// Two-step sign-in screens (IAM-009)
// ---------------------------------------------------------------------------
// The code prompt after a password, the set-up screen an owner or admin meets
// once their venue's deadline has passed, and the card in Settings that
// anybody can use. After a code is accepted the page reloads: every store was
// loaded with the levels a password alone allowed, and a reload is the one
// way to be sure nothing kept them.
// ---------------------------------------------------------------------------

import { useCallback, useEffect, useState } from "react";
import { Fingerprint, Loader2, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { HcosMark } from "@/components/brand/hcos-mark";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  addPasskey, listFactors, listPasskeys, passkeysSupported, removeFactor, removePasskey, startEnrolment, verifyCode,
  type Factor, type Passkey,
} from "@/data/mfa";
import { useAuthStore } from "@/stores/auth-store";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));

function CodeForm({ onCode, label = "Code from your authenticator app" }: { onCode: (code: string) => Promise<void>; label?: string }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <form className="space-y-2" onSubmit={(e) => {
      e.preventDefault();
      setBusy(true);
      setError(null);
      onCode(code).catch((err) => setError(errorText(err))).finally(() => setBusy(false));
    }}>
      <Input aria-label={label} inputMode="numeric" autoComplete="one-time-code" placeholder="123 456" className="h-11 text-center text-lg tracking-widest"
        value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="h-11 w-full" disabled={busy || code.replace(/\s/g, "").length !== 6}>
        {busy && <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />}Confirm
      </Button>
    </form>
  );
}

/** Adding an authenticator app: scan, then prove it with a code. */
export function Enrolment({ onDone, beforeVerify }: { onDone: () => void; beforeVerify?: () => Promise<void> }) {
  const [started, setStarted] = useState<{ factorId: string; qrCode: string; secret: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (!started) {
    return (
      <Button disabled={busy} onClick={() => {
        setBusy(true);
        startEnrolment(`Authenticator ${new Date().toLocaleDateString()}`).then(setStarted)
          .catch((err) => toast.error("Could not start", { description: errorText(err) })).finally(() => setBusy(false));
      }}>
        <ShieldCheck className="mr-1 size-4" aria-hidden="true" />Add an authenticator app
      </Button>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm">Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password and others), then type the code it shows.</p>
      <img src={started.qrCode} alt="QR code for your authenticator app" className="size-44 rounded border bg-white p-2" />
      <p className="text-xs text-muted-foreground">Can't scan? Type this key instead: <code data-testid="totp-secret" className="break-all">{started.secret}</code></p>
      <CodeForm onCode={async (code) => { await beforeVerify?.(); await verifyCode(started.factorId, code); onDone(); }} />
    </div>
  );
}

function Screen({ title, children }: { title: string; children: React.ReactNode }) {
  const signOut = useAuthStore((s) => s.signOut);
  return (
    <div className="flex min-h-svh items-center justify-center p-6">
      <div className="w-full max-w-sm space-y-5">
        <HcosMark />
        <h1 className="text-xl font-semibold">{title}</h1>
        {children}
        <Button variant="ghost" className="w-full" onClick={() => void signOut()}>Sign out</Button>
      </div>
    </div>
  );
}

/** After a password, for anybody who has added an authenticator app. */
export function ChallengeScreen() {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  useEffect(() => { listFactors().then((f) => setFactors(f.filter((x) => x.status === "verified"))).catch(() => setFactors([])); }, []);
  return (
    <Screen title="Confirm it's you">
      <p className="text-sm text-muted-foreground">Enter the 6-digit code from your authenticator app.</p>
      {factors === null ? <Loader2 className="size-5 animate-spin" aria-label="Loading" /> : factors.length === 0
        ? <p className="text-sm">No authenticator app is set up on this account.</p>
        : <CodeForm onCode={async (code) => {
            await markPasskeyOffer();
            await verifyCode(factors[0].id, code);
            window.location.reload();
          }} />}
      <p className="text-xs text-muted-foreground">
        Lost your phone? Another owner of your venue can't remove it for you. Contact support, who will check it is you first.
      </p>
    </Screen>
  );
}

/**
 * The first sign-in of every member (yves, 2026-12-20), and anybody whose
 * venue's deadline has passed without one.
 */
export function RequiredEnrolmentScreen() {
  return (
    <Screen title="Set up two-step sign-in">
      <p className="text-sm text-muted-foreground">
        Everyone at this venue confirms their first sign-in with a code from an authenticator app. After that you
        can sign in with your face or fingerprint instead.
      </p>
      <Enrolment beforeVerify={markPasskeyOffer} onDone={() => window.location.reload()} />
    </Screen>
  );
}

/*
 * The offer of face or fingerprint comes straight after a code, because only
 * a session that has just had one may vouch for a passkey (0278). Accepting
 * the code raises the session, which re-renders the whole app past these
 * screens, so whether to show the offer is decided before the code is sent
 * and kept for this tab only.
 */
const OFFER_KEY = "hcos.passkey-offer";
async function markPasskeyOffer() {
  if (!passkeysSupported()) return;
  const has = await listPasskeys().catch(() => null);
  if (has && has.length === 0) sessionStorage.setItem(OFFER_KEY, "1");
}
export const passkeyOfferPending = () => sessionStorage.getItem(OFFER_KEY) === "1";

export function PasskeyOfferScreen() {
  const done = () => { sessionStorage.removeItem(OFFER_KEY); window.location.reload(); };
  return (
    <Screen title="Two-step sign-in is on">
      <PasskeyOffer onDone={done} />
    </Screen>
  );
}

/** "Next time, use your face or fingerprint", straight after a code. */
export function PasskeyOffer({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3" data-testid="passkey-offer">
      <p className="text-sm">
        Next time, sign in with your face, fingerprint or this device's PIN, with no password or code. It stays on
        this device and can be removed in Settings.
      </p>
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => {
          setBusy(true);
          addPasskey().then(() => { toast.success("Face or fingerprint sign-in is on for this device"); onDone(); })
            .catch((err) => { toast.error("Not set up", { description: errorText(err) }); setBusy(false); });
        }}>
          <Fingerprint className="mr-1 size-4" aria-hidden="true" />Use face or fingerprint
        </Button>
        <Button variant="ghost" disabled={busy} onClick={onDone}>Not now</Button>
      </div>
    </div>
  );
}

/** Settings: this person's passkeys, and adding one from a session that had the code. */
function PasskeyList() {
  const [keys, setKeys] = useState<Passkey[] | null>(null);
  const aal2 = useAuthStore((s) => {
    const t = s.session?.access_token;
    try { return t ? JSON.parse(atob(t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/"))).aal === "aal2" : false; } catch { return false; }
  });
  const load = useCallback(() => { listPasskeys().then(setKeys).catch(() => setKeys([])); }, []);
  useEffect(load, [load]);
  if (!passkeysSupported()) return <p className="text-muted-foreground">This browser cannot use face or fingerprint sign-in.</p>;
  return (
    <div className="space-y-2" data-testid="passkey-list">
      <p className="font-medium">Face or fingerprint</p>
      {keys === null ? <Loader2 className="size-5 animate-spin" aria-label="Loading" /> : (
        <>
          <ul aria-label="Passkeys" className="space-y-1">
            {keys.map((k) => (
              <li key={k.id} className="flex items-center justify-between rounded border px-2 py-1">
                <span>
                  {k.name}, added {new Date(k.createdAt).toLocaleDateString()}
                  {k.lastUsedAt ? `, last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : ""}
                  {!k.trusted && <span className="ml-1 text-status-warning">(not added after a code, so none of your passkeys count until it is removed)</span>}
                </span>
                <Button size="icon" variant="ghost" aria-label={`Remove ${k.name}`}
                  onClick={() => removePasskey(k.id).then(load).catch((err) => toast.error("Not removed", { description: errorText(err) }))}>
                  <Trash2 className="size-4" />
                </Button>
              </li>
            ))}
          </ul>
          {keys.length === 0 && <p className="text-muted-foreground">None yet.</p>}
          {aal2
            ? <Button variant="outline" onClick={() => addPasskey().then(() => { toast.success("Added"); load(); }).catch((err) => toast.error("Not added", { description: errorText(err) }))}>
                <Fingerprint className="mr-1 size-4" aria-hidden="true" />Add this device
              </Button>
            : <p className="text-xs text-muted-foreground">To add one, sign in with your password and code, then come back here.</p>}
        </>
      )}
    </div>
  );
}

/** Settings: anybody may add one; owners and admins are told by when they must. */
export function TwoStepCard({ requiredFrom }: { requiredFrom: string | null }) {
  const [factors, setFactors] = useState<Factor[] | null>(null);
  const load = useCallback(() => {
    listFactors().then((f) => setFactors(f.filter((x) => x.status === "verified"))).catch(() => setFactors([]));
  }, []);
  useEffect(load, [load]);
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Two-step sign-in</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {requiredFrom && (
          <p className={factors && factors.length === 0 ? "text-status-warning" : "text-muted-foreground"}>
            Required for everyone at this venue from {new Date(requiredFrom).toLocaleDateString()}.
          </p>
        )}
        {factors === null ? <Loader2 className="size-5 animate-spin" aria-label="Loading" /> : (
          <>
            <ul aria-label="Authenticator apps" className="space-y-1">
              {factors.map((f) => (
                <li key={f.id} className="flex items-center justify-between rounded border px-2 py-1">
                  <span>{f.friendlyName ?? "Authenticator app"}, added {new Date(f.createdAt).toLocaleDateString()}</span>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${f.friendlyName ?? "authenticator app"}`}
                    onClick={() => removeFactor(f.id).then(load).catch((err) => toast.error("Not removed", { description: errorText(err) }))}>
                    <Trash2 className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
            {factors.length === 0 && <p className="text-muted-foreground">No authenticator app yet.</p>}
            {factors.length > 0 && <p className="text-xs text-muted-foreground">Add a second device too: it is how you get back in if you lose the first.</p>}
            <Enrolment onDone={() => { toast.success("Two-step sign-in is on"); load(); }} />
          </>
        )}
        <PasskeyList />
      </CardContent>
    </Card>
  );
}
