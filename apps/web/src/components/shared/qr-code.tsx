import { useMemo } from "react";
import { qrMatrix } from "@/lib/qr";

/**
 * A QR code as SVG rectangles. Black on white whatever the theme, with the
 * four-module quiet zone the standard asks for: a code on a dark-mode screen
 * or without its margin is one a phone may not read.
 */
export function QrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const m = useMemo(() => qrMatrix(text), [text]);
  const n = m.length;
  const quiet = 4;
  const size = n + quiet * 2;
  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      className={className}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#fff" />
      {m.flatMap((row, r) =>
        row.map((dark, c) =>
          dark ? <rect key={`${r}-${c}`} x={c + quiet} y={r + quiet} width={1} height={1} fill="#000" /> : null,
        ),
      )}
    </svg>
  );
}
