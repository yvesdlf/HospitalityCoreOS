import { cn } from "@/lib/utils";

/**
 * The Hospitality Core OS mark: an H whose crossbar is a pass, with the
 * plate on it. Drawn, not an icon-set glyph, so it is the same everywhere.
 */
export function HcosMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground",
        className,
      )}
      aria-hidden
    >
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2}
        strokeLinecap="round" className="size-1/2">
        <path d="M6 4v16M18 4v16M6 12h12" />
        <circle cx="12" cy="12" r="2.2" fill="currentColor" />
      </svg>
    </span>
  );
}
