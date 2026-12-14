// ---------------------------------------------------------------------------
// Scan a barcode with the camera (PRD-006)
// ---------------------------------------------------------------------------
// Chrome on Android has a native BarcodeDetector. Safari on iOS does not (it
// sits behind a flag that has not worked since iOS 18), so the detector is the
// `barcode-detector` ponyfill: the native one where there is one, ZXing
// compiled to WebAssembly where there is not.
//
// The WebAssembly file is bundled with the app and served from our own origin.
// The library's default fetches it from a public CDN, which would put a
// third party on the path of every scan and fail in a cellar with no signal.
//
// A handheld scanner needs none of this: it types the digits and Enter into
// the search box like a keyboard, and the search resolves them.
// ---------------------------------------------------------------------------

import { useEffect, useRef, useState } from "react";
import { ScanBarcode } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e", "code_128", "code_39", "qr_code"] as const;

async function makeDetector() {
  const [{ BarcodeDetector, prepareZXingModule }, { default: wasmUrl }] = await Promise.all([
    import("barcode-detector/ponyfill"),
    import("zxing-wasm/reader/zxing_reader.wasm?url"),
  ]);
  prepareZXingModule({
    overrides: {
      locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? wasmUrl : prefix + path),
    },
  });
  return new BarcodeDetector({ formats: [...FORMATS] });
}

export function BarcodeScanButton({ onCode }: { onCode: (code: string) => void }) {
  const [open, setOpen] = useState(false);
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  if (!supported) return null;
  return (
    <>
      <Button variant="outline" size="icon" aria-label="Scan a barcode" onClick={() => setOpen(true)}>
        <ScanBarcode className="size-4" />
      </Button>
      {open && (
        <ScanDialog
          onClose={() => setOpen(false)}
          onCode={(c) => { setOpen(false); onCode(c); }}
        />
      )}
    </>
  );
}

function ScanDialog({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Held in a ref so the camera is opened once per dialog. Restarting it on
  // every parent render interrupted play() mid-start, and the AbortError read
  // as "no camera".
  const report = useRef(onCode);
  useEffect(() => { report.current = onCode; }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } }, audio: false,
        });
        // Closed while the permission prompt was up: the cleanup has run with
        // no stream to stop, so stop it here or the camera light stays on.
        if (stopped) { stream.getTracks().forEach((t) => t.stop()); return; }
        const v = video.current!;
        v.srcObject = stream;
        await v.play();
        const detector = await makeDetector();
        const tick = async () => {
          if (stopped) return;
          try {
            const found = await detector.detect(v);
            const code = found.find((b) => b.rawValue.trim() !== "")?.rawValue.trim();
            if (code) { report.current(code); return; }
          } catch { /* a frame that cannot be read is the normal case */ }
          timer = setTimeout(tick, 200);
        };
        void tick();
      } catch (err) {
        // A run that was already torn down (StrictMode runs effects twice in
        // development) has nothing to report.
        if (stopped) return;
        setProblem(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "The camera was not allowed. Allow it in the browser's settings, or type the number."
            : "No camera could be opened. Type the number instead.",
        );
      }
    })();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Scan a barcode</DialogTitle>
          <DialogDescription>Hold the barcode inside the frame.</DialogDescription>
        </DialogHeader>
        {problem ? (
          <p className="text-sm text-status-danger" role="alert">{problem}</p>
        ) : (
          <video ref={video} className="aspect-video w-full rounded-md bg-black object-cover"
            muted playsInline data-testid="scanner-video" />
        )}
      </DialogContent>
    </Dialog>
  );
}
