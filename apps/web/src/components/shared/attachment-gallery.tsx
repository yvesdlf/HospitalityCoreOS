// The photographs on a record, opened through short-lived signed links. The
// list is whatever the attachments policy lets the reader see (0059, 0250).
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  attachmentUrl, fetchAttachments, fetchOpenHold, placeRecordHold,
  type AttachmentParentType, type AttachmentRow, type RecordHold,
} from "@/data/repository";

export function AttachmentGallery({ parentType, parentId, round = 0 }: { parentType: AttachmentParentType; parentId: string; round?: number }) {
  const [items, setItems] = useState<{ row: AttachmentRow; url: string | null }[] | null>(null);

  useEffect(() => {
    let live = true;
    fetchAttachments(parentType, parentId)
      .then((rows) => Promise.all(rows.map(async (row) => ({ row, url: await attachmentUrl(row).catch(() => null) }))))
      .then((r) => live && setItems(r))
      .catch(() => live && setItems([]));
    return () => { live = false; };
  }, [parentType, parentId, round]);

  if (items === null) return <p className="text-sm text-muted-foreground">Reading photographs…</p>;
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No photographs.</p>;
  return (
    <div className="space-y-2">
    <HoldLine parentType={parentType} parentId={parentId} />
    <ul className="flex flex-wrap gap-2" aria-label="Photographs">
      {items.map(({ row, url }) => (
        <li key={row.id} className="w-28 text-xs">
          {url && row.kind === "IMAGE" ? (
            <a href={url} target="_blank" rel="noreferrer"><img src={url} alt={row.caption ?? row.fileName} className="h-20 w-28 rounded border object-cover" /></a>
          ) : url ? (
            <a href={url} target="_blank" rel="noreferrer" className="underline">{row.fileName}</a>
          ) : (
            <span className="text-muted-foreground">{row.fileName} (could not be opened)</span>
          )}
          <div className="truncate text-muted-foreground" title={row.uploadedByEmail ?? ""}>{row.uploadedByEmail}</div>
        </li>
      ))}
    </ul>
    </div>
  );
}

/*
 * Photographs past their retention are deleted (0303). When they are
 * evidence for a complaint or a claim, somebody with edit rights holds them;
 * only an owner releases the hold (Settings > Venue).
 */
function HoldLine({ parentType, parentId }: { parentType: AttachmentParentType; parentId: string }) {
  const [hold, setHold] = useState<RecordHold | null | undefined>(undefined);
  const [round, setRound] = useState(0);
  useEffect(() => {
    let live = true;
    fetchOpenHold(parentType, parentId).then((h) => live && setHold(h)).catch(() => live && setHold(undefined));
    return () => { live = false; };
  }, [parentType, parentId, round]);
  if (hold === undefined) return null;
  if (hold) {
    return (
      <p className="text-xs text-muted-foreground" role="status">
        Kept past their retention: {hold.reason} ({hold.placedByEmail ?? "unknown"}, {hold.placedAt.slice(0, 10)}). An owner releases this in Settings.
      </p>
    );
  }
  return (
    <button type="button" className="text-xs underline" onClick={async () => {
      const reason = window.prompt("Why must these photographs be kept past their retention? For example the complaint or claim.");
      if (!reason?.trim()) return;
      try { await placeRecordHold(parentType, parentId, reason.trim()); toast.success("Held. They will not be deleted until an owner releases the hold."); setRound((r) => r + 1); }
      catch (e) { toast.error(e instanceof Error ? e.message : "Refused"); }
    }}>Keep these photographs past their retention</button>
  );
}
