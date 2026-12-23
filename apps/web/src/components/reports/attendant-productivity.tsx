// HSK-005: rooms per attendant hour, under the housekeeping report.
import { useEffect, useState } from "react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchAttendantProductivity, type AttendantProductivityRow } from "@/data/reports";
import { venueRoomsPerHour } from "@/engine/housekeeping-productivity";

export function AttendantProductivity({ from, to }: { from: string; to: string }) {
  const [rows, setRows] = useState<AttendantProductivityRow[] | null>(null);
  useEffect(() => {
    let live = true;
    fetchAttendantProductivity(from, to).then((r) => { if (live) setRows(r); }).catch(() => { if (live) setRows([]); });
    return () => { live = false; };
  }, [from, to]);
  if (!rows || rows.length === 0) return null;
  const venue = venueRoomsPerHour(rows);
  return (
    <section className="mt-6 space-y-2" aria-labelledby="hk-productivity">
      <h3 id="hk-productivity" className="text-sm font-medium">Rooms per attendant hour</h3>
      <p className="max-w-prose text-sm text-muted-foreground">
        {venue.rate === null ? "No rostered time in this period, so no rate." :
          <>The venue: <span className="font-medium tabular-nums text-foreground">{venue.rate}</span> rooms an hour ({venue.rooms} rooms in {venue.hours} rostered hours).</>}
        {" "}Hours are the published rota, less breaks, on the days each attendant had rooms.
        {venue.unrostered > 0 && ` ${venue.unrostered} room${venue.unrostered === 1 ? " was" : "s were"} finished by someone with nothing on the rota that day, and ${venue.unrostered === 1 ? "is" : "are"} left out of the rate.`}
      </p>
      <Table>
        <TableHeader><TableRow>
          <TableHead>Attendant</TableHead>
          <TableHead className="text-right">Days</TableHead>
          <TableHead className="text-right">Rooms finished</TableHead>
          <TableHead className="text-right">Sent back</TableHead>
          <TableHead className="text-right">Rostered hours</TableHead>
          <TableHead className="text-right">Rooms an hour</TableHead>
        </TableRow></TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.employeeId}>
              <TableCell>{r.name}</TableCell>
              <TableCell className="text-right tabular-nums">{r.days}</TableCell>
              <TableCell className="text-right tabular-nums">{r.roomsFinished}</TableCell>
              <TableCell className="text-right tabular-nums">{r.roomsRejected}</TableCell>
              <TableCell className="text-right tabular-nums">{(r.minutesRostered / 60).toFixed(1)}</TableCell>
              <TableCell className="text-right tabular-nums">{r.roomsPerHour === null ? <span className="text-muted-foreground">not rostered</span> : r.roomsPerHour.toFixed(2)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
