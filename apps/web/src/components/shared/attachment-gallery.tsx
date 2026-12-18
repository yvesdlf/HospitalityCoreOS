// The photographs on a record, opened through short-lived signed links. The
// list is whatever the attachments policy lets the reader see (0059, 0250).
import { useEffect, useState } from "react";
import { attachmentUrl, fetchAttachments, type AttachmentParentType, type AttachmentRow } from "@/data/repository";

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
  );
}
