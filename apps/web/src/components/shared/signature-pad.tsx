// ---------------------------------------------------------------------------
// A signature drawn on the screen, kept as a picture (NOT-005)
// ---------------------------------------------------------------------------
// Pointer events, so a finger, a stylus and a mouse all draw. The result is a
// PNG attached to the record like a photograph: the same storage, size limits
// and retention, and nothing new for an inspector to be told about.
// ---------------------------------------------------------------------------

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";

export function SignaturePad({ label, onDone, disabled }: {
  label: string;
  onDone: (png: File) => void | Promise<void>;
  disabled?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [marked, setMarked] = useState(false);

  function point(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = canvas.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height };
  }

  return (
    <div className="space-y-2">
      <canvas
        ref={canvas}
        width={600}
        height={180}
        aria-label={label}
        role="img"
        data-testid="signature-pad"
        className="h-36 w-full touch-none rounded-md border bg-white"
        onPointerDown={(e) => {
          if (disabled) return;
          drawing.current = true;
          canvas.current!.setPointerCapture(e.pointerId);
          const g = canvas.current!.getContext("2d")!;
          const p = point(e);
          g.lineWidth = 3; g.lineCap = "round"; g.strokeStyle = "#111";
          g.beginPath(); g.moveTo(p.x, p.y);
        }}
        onPointerMove={(e) => {
          if (!drawing.current) return;
          const g = canvas.current!.getContext("2d")!;
          const p = point(e);
          g.lineTo(p.x, p.y); g.stroke();
          setMarked(true);
        }}
        onPointerUp={() => { drawing.current = false; }}
      />
      <div className="flex gap-2">
        <Button type="button" size="sm" variant="outline" disabled={disabled || !marked}
          onClick={() => {
            canvas.current!.getContext("2d")!.clearRect(0, 0, 600, 180);
            setMarked(false);
          }}>
          Clear
        </Button>
        <Button type="button" size="sm" disabled={disabled || !marked}
          onClick={() => canvas.current!.toBlob((b) => {
            if (b) void onDone(new File([b], "signature.png", { type: "image/png" }));
          }, "image/png")}>
          Use this signature
        </Button>
      </div>
    </div>
  );
}
