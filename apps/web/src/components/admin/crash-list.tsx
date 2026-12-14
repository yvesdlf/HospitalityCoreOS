// ---------------------------------------------------------------------------
// What went wrong on people's screens (PLT-009)
// ---------------------------------------------------------------------------
// The last hundred crash reports, newest first. The request id is the one to
// search the server logs for; the path is where it happened. Kept 30 days.
// ---------------------------------------------------------------------------

import { useEffect, useState } from "react";
import { fetchClientErrors, type ClientError } from "@/data/crashes";
import { useLocaleStore } from "@/stores/locale-store";

export function CrashList() {
  const [rows, setRows] = useState<ClientError[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const locale = useLocaleStore((s) => s.locale);
  useEffect(() => {
    fetchClientErrors().then(setRows).catch((e) => setFailed(e instanceof Error ? e.message : String(e)));
  }, []);

  if (failed) return <p role="alert" className="text-sm text-status-danger">Could not read the crash list: {failed}</p>;
  if (!rows) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground" data-testid="no-crashes">No crashes recorded in the last 30 days.</p>;
  }
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full text-sm" aria-label="Crashes">
        <thead>
          <tr className="border-b text-left">
            <th className="p-2">When</th>
            <th className="p-2">What</th>
            <th className="p-2">Where</th>
            <th className="p-2">Request id</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b align-top" data-testid="crash-row">
              <td className="p-2 whitespace-nowrap">{new Date(r.occurredAt).toLocaleString(locale)}</td>
              <td className="p-2">{r.message}</td>
              <td className="p-2 text-muted-foreground">{r.whereSeen}{r.path ? ` · ${r.path}` : ""}</td>
              <td className="p-2 font-mono text-xs">{r.correlationId ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="p-2 text-xs text-muted-foreground">
        Kept in this system for 30 days and seen only by administrators. Nothing is sent to an outside service.
      </p>
    </div>
  );
}
