// ---------------------------------------------------------------------------
// The clock-in kiosk (PPL-004, 0270)
// ---------------------------------------------------------------------------
// A tablet by the staff entrance, signed in by a manager. A person types
// their employee number and PIN and is clocked in, or out if they are in.
// Everything that decides who and whether is kiosk_punch's job; this screen
// only collects the digits, takes the photo when the venue asks for one, and
// says what happened in big type so nobody walks off unsure.
//
// It clears itself after every punch and after a short idle, because the
// next person to touch it is somebody else.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fetchKioskSettings, kioskPunch, uploadKioskPhoto, type KioskResult } from "@/data/people";
import { useAuthStore } from "@/stores/auth-store";
import { useCanWriteSection } from "@/stores/access-store";

const IDLE_MS = 20_000;

export function KioskPage() {
  const orgId = useAuthStore((s) => s.activeOrg?.id ?? null);
  const canRun = useCanWriteSection("PEOPLE");
  const [number, setNumber] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<KioskResult | null>(null);
  const [requirePhoto, setRequirePhoto] = useState(false);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => { void fetchKioskSettings().then((s) => setRequirePhoto(s.requirePhoto)).catch(() => undefined); }, []);

  // The camera runs only while the venue asks for photos.
  useEffect(() => {
    if (!requirePhoto || !navigator.mediaDevices?.getUserMedia) return;
    let stream: MediaStream | null = null;
    void navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } }).then((s) => {
      stream = s;
      if (video.current) video.current.srcObject = s;
    }).catch(() => undefined);
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [requirePhoto]);

  useEffect(() => {
    if (!result && !number && !pin) return;
    const t = setTimeout(() => { setNumber(""); setPin(""); setResult(null); }, result ? 6_000 : IDLE_MS);
    return () => clearTimeout(t);
  }, [result, number, pin]);

  async function snap(): Promise<Blob | null> {
    const v = video.current;
    if (!v || !v.videoWidth) return null;
    const c = document.createElement("canvas");
    c.width = 480; c.height = Math.round((480 * v.videoHeight) / v.videoWidth);
    c.getContext("2d")?.drawImage(v, 0, 0, c.width, c.height);
    return new Promise((r) => c.toBlob((b) => r(b), "image/jpeg", 0.7));
  }

  async function punch() {
    if (!orgId) return;
    setBusy(true);
    try {
      let photoPath: string | null = null;
      if (requirePhoto) {
        const blob = await snap();
        if (blob) photoPath = await uploadKioskPhoto(orgId, blob);
      }
      setResult(await kioskPunch({ orgId, employeeNumber: number.trim(), pin, photoPath }));
    } catch (err) {
      setResult({ ok: false, reason: err instanceof Error ? err.message : String(err) });
    } finally {
      setPin(""); setNumber(""); setBusy(false);
    }
  }

  if (!canRun) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <h1 className="text-xl font-semibold">Clock-in kiosk</h1>
        <p className="mt-2 text-muted-foreground">A kiosk is signed in by somebody who can edit People. Ask a manager to open it.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-4 p-6" data-testid="kiosk">
      <h1 className="text-center text-2xl font-semibold">Clock in or out</h1>
      {requirePhoto && <video ref={video} autoPlay playsInline muted className="mx-auto h-40 rounded-lg bg-muted" aria-label="Camera" />}
      {result ? (
        <div role="status" className={`rounded-lg p-6 text-center text-xl ${result.ok ? "bg-status-success-soft" : "bg-status-warning-soft"}`}>
          {result.ok
            ? `${result.action === "IN" ? "Good morning" : "See you"}, ${result.firstName}. Clocked ${result.action === "IN" ? "in" : "out"} at ${new Date(result.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`
            : result.reason}
        </div>
      ) : (
        <>
          <Input aria-label="Employee number" placeholder="Employee number" value={number} autoComplete="off"
            onChange={(e) => setNumber(e.target.value)} className="h-14 text-center text-2xl" />
          <Input aria-label="PIN" placeholder="PIN" value={pin} type="password" inputMode="numeric" autoComplete="off"
            maxLength={6} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="h-14 text-center text-2xl tracking-widest" />
          <Button size="lg" className="h-14 text-lg" disabled={busy || !number.trim() || pin.length < 4} onClick={() => void punch()}>
            Punch
          </Button>
        </>
      )}
    </div>
  );
}
