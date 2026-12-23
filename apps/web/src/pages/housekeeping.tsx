// ---------------------------------------------------------------------------
// Housekeeping — the board, the sheets, inspections and lost property
// ---------------------------------------------------------------------------
// The board leads, because the question a housekeeper is asked all day is
// "which rooms can I sell" and every other screen here is a report on how the
// morning went.
//
// Two things are said out loud on this page rather than implied.
//
// Occupancy is recorded, not known: there is no property management system
// behind it, so the board shows how old the figure is and lets somebody fix it
// rather than presenting a guess as fact.
//
// A clean room is not a sellable room. Only an inspected one is, because
// "clean" is the attendant's own opinion of their own work, and a front desk
// that sells on it finds out the difference through the guest.
// ---------------------------------------------------------------------------

import { venueToday } from "@/lib/today";
import { useEffect, useMemo, useState } from "react";
import {
  BedDouble, ClipboardCheck, Search, PackageSearch, Users, Sparkles, TriangleAlert,
} from "lucide-react";
import { toast } from "sonner";

import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusChip, type StatusTone } from "@/components/shared/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SignaturePad } from "@/components/shared/signature-pad";
import { AttachmentGallery } from "@/components/shared/attachment-gallery";
import { makeBoardSnapshot, snapshotAge, type BoardSnapshot } from "@/engine/board-snapshot";
import { loadBoardSnapshot, saveBoardSnapshot } from "@/lib/board-snapshot-storage";
import { PublicAreasTab } from "@/components/housekeeping/public-areas-tab";
import { LogRoomUseButton, RoomUsePanel } from "@/components/housekeeping/room-use";
import {
  fetchHousekeepingBoard, fetchRoomTypes, fetchHousekeepingWorkload,
  fetchLostProperty, fetchHousekeepingReplenishment,
  setRoomState, setRoomOccupancy, setRoomGuestFlags, publishHousekeepingSheet,
  finishHousekeepingTask, inspectHousekeepingTask,
  fetchActiveInspectionChecklists, inspectWithChecklist, saveInspectionChecklist,
  bookLostProperty, releaseLostProperty, fetchEmployees, attachLostPropertyImage,
  fetchLostPropertyDue, fetchLostPropertyHoldDays, setLostPropertyHoldDays, type LostPropertyDue,
  type BoardRow, type RoomTypeRow, type WorkloadRow,
  type LostPropertyRow, type ReplenishmentRow,
} from "@/data/repository";
import { isSupabaseConfigured } from "@/lib/supabase";
import { assess, checklistFor, keyFor, type Answers, type Checklist, type ChecklistItem } from "@/engine/inspection-checklist";
import { useAuthStore } from "@/stores/auth-store";
import { useOrgId } from "@/hooks/use-org-id";
import { filterRooms, choices, NO_FILTER, NONE, type RoomFilter } from "@/engine/room-board-filter";
import {
  proposeSheets, summariseBoard, cleanVariance,
  type RoomLike, type AttendantLike, type ProposedTask, type SheetProposal,
} from "@/engine/housekeeping";

const STATE_TONE: Record<string, StatusTone> = {
  DIRTY: "warning",
  IN_PROGRESS: "info",
  CLEAN: "info",
  INSPECTED: "success",
  OUT_OF_SERVICE: "danger",
};

const STATE_LABEL: Record<string, string> = {
  DIRTY: "Dirty", IN_PROGRESS: "Being cleaned", CLEAN: "Clean, not inspected",
  INSPECTED: "Inspected", OUT_OF_SERVICE: "Out of service",
};

// Gap Brief Part 2 §4.1: the board shows early arrival, VIP and late checkout.
// They are today's facts; the database drops them at the venue's midnight.
const GUEST_FLAGS: { code: string; label: string }[] = [
  { code: "EARLY_ARRIVAL", label: "Early arrival" },
  { code: "VIP", label: "VIP" },
  { code: "LATE_CHECKOUT", label: "Late checkout" },
];
// Flagged rooms first, early arrivals before VIPs before late checkouts: the
// order a supervisor would send someone round in.
function priorityOf(flags: string[]): number {
  if (flags.includes("EARLY_ARRIVAL")) return 0;
  if (flags.includes("VIP")) return 1;
  if (flags.includes("LATE_CHECKOUT")) return 2;
  return 3;
}

function ageOf(iso: string | null, now: number): string {
  if (!iso) return "never set";
  const hours = (now - new Date(iso).getTime()) / 3600000;
  if (hours < 1) return "just now";
  if (hours < 24) return `${Math.floor(hours)} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

export function HousekeepingPage() {
  const [board, setBoard] = useState<BoardRow[]>([]);
  // HSK-002: filters on the board, kept for the session.
  const [filter, setFilter] = useState<RoomFilter>(() => {
    try { return { ...NO_FILTER, ...JSON.parse(sessionStorage.getItem("hcos.hk-filter") ?? "{}") }; } catch { return NO_FILTER; }
  });
  useEffect(() => { try { sessionStorage.setItem("hcos.hk-filter", JSON.stringify(filter)); } catch { /* private mode */ } }, [filter]);
  const [proposal, setProposal] = useState<{ plan: SheetProposal; attendants: AttendantLike[] } | null>(null);
  const shown = useMemo(
    () => [...filterRooms(board, filter)].sort((a, b) => priorityOf(a.guestFlags) - priorityOf(b.guestFlags)),
    [board, filter],
  );
  const [types, setTypes] = useState<RoomTypeRow[]>([]);
  const [workload, setWorkload] = useState<WorkloadRow[]>([]);
  const [lost, setLost] = useState<LostPropertyRow[]>([]);
  const [due, setDue] = useState<LostPropertyDue[]>([]);
  const [stock, setStock] = useState<ReplenishmentRow[]>([]);
  const [people, setPeople] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  // HSK-002: the board last read on this device, shown read-only while the
  // connection is down. Null while live.
  const [offline, setOffline] = useState<BoardSnapshot | null>(null);
  const [offlineNoSnapshot, setOfflineNoSnapshot] = useState(false);
  const orgIdForSnapshot = useOrgId();
  const userId = useAuthStore((st) => st.session?.user.id ?? null);
  const [inspecting, setInspecting] = useState<BoardRow | null>(null);
  const [booking, setBooking] = useState(false);
  const [outOfService, setOutOfService] = useState<BoardRow | null>(null);
  /*
   * When the board was last read.
   *
   * Staleness used to be measured against `Date.now()` inside a `useMemo`,
   * which is impure: the memo is keyed on the board, so the answer never
   * changed as time passed, and the same board rendered differently depending
   * on when the component happened to re-render. Measured against the moment
   * the data actually arrived instead, which is also the honest reading —
   * "these figures were this old when we fetched them".
   */
  const [readAt, setReadAt] = useState(() => Date.now());

  async function load() {
    if (!isSupabaseConfigured) { setLoading(false); return; }
    setLoading(true);
    try {
      const [b, t, w, l, s, emp, d] = await Promise.all([
        fetchHousekeepingBoard(), fetchRoomTypes(), fetchHousekeepingWorkload(),
        fetchLostProperty(), fetchHousekeepingReplenishment(), fetchEmployees(), fetchLostPropertyDue(),
      ]);
      setBoard(b); setTypes(t); setWorkload(w); setLost(l); setStock(s); setDue(d);
      setPeople(emp.map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}` })));
      setReadAt(Date.now());
      setOffline(null); setOfflineNoSnapshot(false);
      if (orgIdForSnapshot && userId) {
        saveBoardSnapshot(makeBoardSnapshot(b, { orgId: orgIdForSnapshot, userId }, venueToday(), new Date()));
      }
    } catch (e) {
      // A failed read with no connection, or a database that cannot be
      // reached, falls back to the board as it was last read today.
      const saved = userId ? loadBoardSnapshot(orgIdForSnapshot, userId, venueToday()) : null;
      if (saved) {
        setOffline(saved);
        setBoard(saved.rooms.map((r) => ({
          ...r, stateChangedAt: saved.takenAt, occupancySetAt: null, outOfServiceReason: null,
          roomType: null, roomTypeId: null, locationId: "", locationName: "", taskId: null,
          standardMinutes: null, actualMinutes: null, jobsOpen: r.jobsBlocking,
        })));
      } else if (!navigator.onLine) {
        setOfflineNoSnapshot(true);
      } else {
        toast.error(e instanceof Error ? e.message : "Could not load housekeeping");
      }
    } finally { setLoading(false); }
  }

  useEffect(() => { void load(); }, [orgIdForSnapshot, userId]);
  // Read again the moment the connection comes back, so the stale board is
  // replaced without anybody having to think of reloading.
  useEffect(() => {
    const back = () => { void load(); };
    window.addEventListener("online", back);
    return () => window.removeEventListener("online", back);
  }, [orgIdForSnapshot, userId]);

  const summary = useMemo(
    () => summariseBoard(board.map((r) => ({
      state: r.state, jobsBlocking: r.jobsBlocking, taskStatus: r.taskStatus,
    }))),
    [board],
  );

  const unassigned = useMemo(
    () => board.filter((r) => r.taskId === null && r.state !== "INSPECTED"
                              && r.state !== "OUT_OF_SERVICE"),
    [board],
  );

  const stale = useMemo(
    () => board.filter((r) => r.occupancySetAt === null
      || readAt - new Date(r.occupancySetAt).getTime() > 36 * 3600000),
    [board, readAt],
  );

  const toInspect = useMemo(
    () => board.filter((r) => r.state === "CLEAN" && r.taskStatus === "DONE"),
    [board],
  );

  async function proposeAndPublish() {
    const rooms: RoomLike[] = unassigned.map((r) => ({
      id: r.roomId, roomNumber: r.roomNumber, roomTypeId: r.roomTypeId,
      state: r.state, occupancy: r.occupancy, jobsBlocking: r.jobsBlocking,
    }));
    const attendants: AttendantLike[] = workload
      .filter((w) => w.minutesRostered > 0)
      .map((w) => ({
        employeeId: w.employeeId, name: w.name,
        minutesRostered: w.minutesRostered, minutesAssigned: w.minutesAssigned,
      }));

    if (attendants.length === 0) {
      toast.error("Nobody is rostered today. Publish the rota first.");
      return;
    }

    const plan = proposeSheets(rooms, types.map((t) => ({
      id: t.id, code: t.code, departureMinutes: t.departureMinutes,
      stayoverMinutes: t.stayoverMinutes, deepCleanMinutes: t.deepCleanMinutes,
    })), attendants);

    if (plan.tasks.length === 0) {
      toast.error("Nothing could be assigned. Check the rota and open jobs.");
      return;
    }
    // A suggestion, not a decision (Gap Brief §4.2): the supervisor sees the
    // split and can move rooms before anything is published or anyone told.
    setProposal({ plan, attendants });
  }

  async function publishProposal(tasks: ProposedTask[], unassignedCount: number) {
    const result = await publishHousekeepingSheet(
      tasks.map((t) => ({
        roomId: t.roomId, kind: t.kind,
        standardMinutes: t.standardMinutes, employeeId: t.employeeId,
      })),
      venueToday(),
    );

    if (result.refused.length > 0) {
      toast.error(`${result.created} assigned, ${result.refused.length} refused: ${result.refused[0].message}`);
    } else if (unassignedCount > 0) {
      toast.success(`${result.created} rooms assigned. ${unassignedCount} could not be — see the sheet.`);
    } else {
      toast.success(`${result.created} rooms assigned.`);
    }
    setProposal(null);
    await load();
  }

  return (
    <div className="p-6">
      <PageHeader
        title="Housekeeping"
        description="The room board, today's sheets and inspections. Work is assigned within the rota, never past it."
      >
        <Button onClick={proposeAndPublish} disabled={unassigned.length === 0 || offline !== null}>
          <Sparkles className="size-4" />Build today's sheets
        </Button>
      </PageHeader>

      {offline && (
        <div role="status" className="mb-4 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
          <p className="font-medium">No connection. This is the board as it was read {snapshotAge(offline.takenAt, new Date(readAt))}.</p>
          <p className="text-xs text-muted-foreground">
            Nothing can be changed until the connection is back: a room marked clean from an old board could reach a
            guest before anybody inspected it. It reloads by itself when the connection returns.
          </p>
        </div>
      )}
      {offlineNoSnapshot && (
        <div role="status" className="mb-4 rounded-lg border p-3 text-sm">
          No connection, and no board has been read on this device today. Open housekeeping once while connected and it
          will be kept here for when the connection drops.
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Sellable now" value={summary.sellable}
              hint={`${summary.clean} clean but not inspected`} />
        <Stat label="Still to clean" value={summary.dirty + summary.inProgress}
              hint={`${unassigned.length} not on a sheet`} />
        <Stat label="Held by engineering" value={summary.blocked}
              hint="Open emergency or high job" danger={summary.blocked > 0} />
        <Stat label="Occupancy unconfirmed" value={stale.length}
              hint="Nobody has set it since yesterday" danger={stale.length > 0} />
      </div>

      {stale.length > 0 && (
        <div className="mt-4 rounded-lg border border-status-warning bg-status-warning-soft p-3">
          <p className="text-sm text-status-warning">
            <TriangleAlert className="mr-1 inline size-4" />
            {stale.length} room{stale.length === 1 ? " has" : "s have"} no recent occupancy.
            There is no property management system behind this board, so arrivals and
            departures are whatever somebody last recorded — a stale list sends an
            attendant to a room that was never vacated.
          </p>
        </div>
      )}

      <Tabs defaultValue="board" className="mt-6">
        <TabsList>
          <TabsTrigger value="board">
            <BedDouble className="size-4" />Board ({board.length})
          </TabsTrigger>
          <TabsTrigger value="inspect">
            <ClipboardCheck className="size-4" />To inspect ({toInspect.length})
          </TabsTrigger>
          <TabsTrigger value="team">
            <Users className="size-4" />Team
          </TabsTrigger>
          <TabsTrigger value="areas">
            <Sparkles className="size-4" />Public areas
          </TabsTrigger>
          <TabsTrigger value="lost">
            <Search className="size-4" />Lost property ({lost.filter((l) => l.status === "HELD").length})
          </TabsTrigger>
          <TabsTrigger value="stock">
            <PackageSearch className="size-4" />Amenities ({stock.length})
          </TabsTrigger>
        </TabsList>

        {/* ── The board ────────────────────────────────────────────────── */}
        <TabsContent value="board" className="mt-4">
          {loading ? <Loading /> : board.length === 0 ? (
            <EmptyState icon={BedDouble} title="No rooms yet">
              A room is a location of kind "guest room", with a room type that says
              how long it takes to clean. The room type is what lets a morning's
              sheets be balanced on minutes rather than on room count.
            </EmptyState>
          ) : (
            <>
            <div className="mb-3 flex flex-wrap items-end gap-2" role="search" aria-label="Filter rooms">
              <Input aria-label="Find a room" placeholder="Room…" className="h-8 w-28"
                value={filter.search} onChange={(e) => setFilter((f) => ({ ...f, search: e.target.value }))} />
              {([
                ["floor", "Floor", (v: string) => v === NONE ? "no floor" : `floor ${v}`],
                ["state", "State", (v: string) => STATE_LABEL[v] ?? v.toLowerCase()],
                ["occupancy", "Occupancy", (v: string) => v.toLowerCase()],
                ["attendant", "Attendant", (v: string) => v === NONE ? "unassigned" : v],
              ] as const).map(([key, label, show]) => (
                <select key={key} aria-label={`Filter by ${label.toLowerCase()}`}
                  className="h-8 rounded-md border bg-background px-2 text-sm"
                  value={filter[key]} onChange={(e) => setFilter((f) => ({ ...f, [key]: e.target.value }))}>
                  <option value="">{label}: all</option>
                  {choices(board, key).map((c) => <option key={c.value} value={c.value}>{show(c.value)} ({c.count})</option>)}
                </select>
              ))}
              {JSON.stringify(filter) !== JSON.stringify(NO_FILTER) && (
                <Button variant="ghost" size="sm" onClick={() => setFilter(NO_FILTER)}>
                  Show all {board.length}
                </Button>
              )}
              <span className="text-xs text-muted-foreground" aria-live="polite">{shown.length} of {board.length} rooms</span>
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Room</TableHead>
                    <TableHead>State</TableHead>
                    <TableHead>Occupancy</TableHead>
                    <TableHead>Today</TableHead>
                    <TableHead>Engineering</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((r) => {
                    const v = cleanVariance(r.standardMinutes ?? 0, r.actualMinutes);
                    return (
                      <TableRow key={r.roomId}>
                        <TableCell>
                          <div className="font-medium">{r.roomNumber}</div>
                          <div className="text-xs text-muted-foreground">
                            {r.roomTypeName ?? "no type"}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1" role="group" aria-label={`Today's guest flags for room ${r.roomNumber}`}>
                            {GUEST_FLAGS.map((f) => {
                              const on = r.guestFlags.includes(f.code);
                              return (
                                <button key={f.code} type="button" aria-pressed={on}
                                  className={`rounded-full border px-2 text-[11px] leading-5 ${on ? "border-primary bg-primary text-primary-foreground" : "text-muted-foreground"}`}
                                  onClick={async () => {
                                    try {
                                      await setRoomGuestFlags(r.roomId, on ? r.guestFlags.filter((x) => x !== f.code) : [...r.guestFlags, f.code]);
                                      await load();
                                    } catch (err) { toast.error(err instanceof Error ? err.message : "Refused"); }
                                  }}>
                                  {f.label}
                                </button>
                              );
                            })}
                          </div>
                        </TableCell>
                        <TableCell>
                          <StatusChip tone={STATE_TONE[r.state]}>
                            {r.state === "OUT_OF_SERVICE" && r.outOfOrder ? "Out of order" : STATE_LABEL[r.state] ?? r.state}
                          </StatusChip>
                          {r.outOfServiceReason && (
                            <div className="mt-1 text-xs text-muted-foreground">
                              {r.outOfServiceReason}
                            </div>
                          )}
                        </TableCell>
                        <TableCell>
                          <select
                            aria-label={`Occupancy for room ${r.roomNumber}`}
                            className="h-8 rounded-md border bg-background px-2 text-sm"
                            value={r.occupancy}
                            onChange={async (e) => {
                              try {
                                await setRoomOccupancy(r.roomId, e.target.value);
                                await load();
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Refused");
                              }
                            }}
                          >
                            {["VACANT","OCCUPIED","ARRIVAL","DEPARTURE","STAYOVER","UNKNOWN"]
                              .map((o) => <option key={o} value={o}>{o.toLowerCase()}</option>)}
                          </select>
                          <div className="mt-1 text-xs text-muted-foreground">
                            set {ageOf(r.occupancySetAt, readAt)}
                          </div>
                        </TableCell>
                        <TableCell className="text-sm">
                          {r.attendant ? (
                            <>
                              <div>{r.attendant}</div>
                              <div className="text-xs text-muted-foreground">
                                {r.taskStatus?.toLowerCase()}
                                {v.state !== "unknown" && v.deltaMinutes !== null &&
                                  ` · ${v.deltaMinutes > 0 ? "+" : ""}${v.deltaMinutes} min`}
                              </div>
                            </>
                          ) : (
                            <span className="text-muted-foreground">not assigned</span>
                          )}
                        </TableCell>
                        <TableCell className="text-sm">
                          {r.jobsBlocking > 0 ? (
                            <span className="text-status-danger">
                              {r.jobsBlocking} blocking
                            </span>
                          ) : r.jobsOpen > 0 ? (
                            <span className="text-muted-foreground">{r.jobsOpen} open</span>
                          ) : "—"}
                        </TableCell>
                        <TableCell className="text-right">
                          <RoomActions
                            row={r}
                            onFinish={async () => {
                              if (!r.taskId) return;
                              try {
                                await finishHousekeepingTask(r.taskId, null);
                                await setRoomState(r.roomId, "CLEAN");
                                toast.success("Marked clean. A supervisor inspects it.");
                                await load();
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Refused");
                              }
                            }}
                            onInspect={() => setInspecting(r)}
                            onOutOfService={() => setOutOfService(r)}
                          />
                          <LogRoomUseButton roomId={r.roomId} roomNumber={r.roomNumber} />
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            </>
          )}
        </TabsContent>

        {/* ── Inspections ──────────────────────────────────────────────── */}
        <TabsContent value="inspect" className="mt-4">
          {toInspect.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="Nothing waiting to inspect">
              A room appears here once its attendant marks it clean. Until somebody
              other than the attendant has passed it, it is not sellable.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Room</TableHead>
                    <TableHead>Cleaned by</TableHead>
                    <TableHead>Took</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {toInspect.map((r) => {
                    const v = cleanVariance(r.standardMinutes ?? 0, r.actualMinutes);
                    return (
                      <TableRow key={r.roomId}>
                        <TableCell className="font-medium">{r.roomNumber}</TableCell>
                        <TableCell className="text-sm">{r.attendant ?? "—"}</TableCell>
                        <TableCell className="text-sm">
                          {r.actualMinutes === null ? "not recorded"
                            : `${r.actualMinutes} of ${r.standardMinutes} min`}
                          {v.state === "fast" && (
                            <div className="text-xs text-muted-foreground">
                              Well under the standard
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => setInspecting(r)}>
                            Inspect
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            You cannot inspect a room you cleaned. The database refuses it on the signed-in
            account, not on the name typed into the form.
          </p>
          <ChecklistEditor roomTypes={types} />
        </TabsContent>

        {/* ── Team ─────────────────────────────────────────────────────── */}
        <TabsContent value="team" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Today's sheets against today's rota</CardTitle>
            </CardHeader>
            <CardContent>
              {workload.length === 0 ? (
                <EmptyState icon={Users} title="No staff records">
                  Attendants come from Human Resources. Their published shifts are
                  what decides how much work can be given to them.
                </EmptyState>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Attendant</TableHead>
                      <TableHead>Rostered</TableHead>
                      <TableHead>Assigned</TableHead>
                      <TableHead>Rooms</TableHead>
                      <TableHead>Finished</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workload.map((w) => {
                      const over = w.minutesAssigned > w.minutesRostered;
                      return (
                        <TableRow key={w.employeeId}>
                          <TableCell className="font-medium">{w.name}</TableCell>
                          <TableCell className="text-sm">
                            {w.minutesRostered === 0
                              ? <span className="text-muted-foreground">not on</span>
                              : `${w.minutesRostered} min`}
                          </TableCell>
                          <TableCell className={`text-sm ${over ? "text-status-danger" : ""}`}>
                            {w.minutesAssigned} min
                          </TableCell>
                          <TableCell className="text-sm">{w.roomsAssigned}</TableCell>
                          <TableCell className="text-sm">{w.roomsFinished}</TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              )}
              <p className="mt-3 text-xs text-muted-foreground">
                A sheet that exceeds somebody's rostered minutes is refused rather than
                flagged. A sheet nobody can finish is why rooms get signed clean without
                being cleaned.
              </p>
            </CardContent>
          </Card>
        </TabsContent>

        {/* ── Lost property ────────────────────────────────────────────── */}
        <TabsContent value="areas" className="mt-4">
          <PublicAreasTab people={people} />
        </TabsContent>

        <TabsContent value="lost" className="mt-4">
          <LostPropertyHold onChanged={load} />
          {due.length > 0 && (
            <div className="mb-3 rounded-lg border border-amber-500/50 bg-amber-500/10 p-3 text-sm" role="status">
              <p className="font-medium">Past their hold, still here ({due.length})</p>
              <ul className="mt-1 space-y-0.5 text-xs">
                {due.map((d) => (
                  <li key={d.id}>{d.reference} · {d.description}{d.storageRef ? ` · ${d.storageRef}` : ""} · held until {d.holdUntil} ({d.daysPastHold} day{d.daysPastHold === 1 ? "" : "s"} ago)</li>
                ))}
              </ul>
              <p className="mt-1 text-xs text-muted-foreground">Each can now be disposed of or donated with Release. Nothing is thrown away automatically.</p>
            </div>
          )}
          {lost.length > 0 && (
            <div className="mb-3 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setBooking(true)}>
                Book an item in
              </Button>
            </div>
          )}
          {lost.length === 0 ? (
            <EmptyState
              icon={Search}
              title="Nothing booked in"
              action={
                <Button variant="outline" onClick={() => setBooking(true)}>
                  Book an item in
                </Button>
              }
            >
              An item found in a room is held for the venue's hold period and gets a reference.
              Returning it records who it went to; disposing of it early has to
              say why.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Reference</TableHead>
                    <TableHead>Item</TableHead>
                    <TableHead>Found</TableHead>
                    <TableHead>Held until</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {lost.map((l) => (
                    <TableRow key={l.id}>
                      <TableCell className="font-mono text-xs">{l.reference}</TableCell>
                      <TableCell className="text-sm">{l.description}<LostPhotos id={l.id} /></TableCell>
                      <TableCell className="text-sm">{l.foundOn}</TableCell>
                      <TableCell className="text-sm">{l.holdUntil ?? "—"}</TableCell>
                      <TableCell>
                        <StatusChip tone={l.status === "HELD" ? "neutral" : "success"}>
                          {l.status.toLowerCase()}
                        </StatusChip>
                        {l.releasedTo && (
                          <div className="mt-1 text-xs text-muted-foreground">
                            to {l.releasedTo}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        {l.status === "HELD" && (
                          <ReleaseButton item={l} onDone={load} />
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Items are held for the venue's hold period. Somebody else's property is not the venue's to
            clear out because a cupboard is full — disposing early is possible and has to
            be written down.
          </p>
        </TabsContent>

        {/* ── Amenities ────────────────────────────────────────────────── */}
        <TabsContent value="stock" className="mt-4">
          {stock.length === 0 ? (
            <EmptyState icon={PackageSearch} title="No amenities configured">
              Link a product to a room type and this shows what today's cleans will
              consume against what is on the shelf. Amenities are ordinary stock in
              the same ledger as the kitchen, so reordering goes through Purchasing.
            </EmptyState>
          ) : (
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Product</TableHead>
                    <TableHead>Needed today</TableHead>
                    <TableHead>On hand</TableHead>
                    <TableHead>After today</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stock.map((s) => (
                    <TableRow key={s.productId}>
                      <TableCell className="font-medium">{s.productName}</TableCell>
                      <TableCell className="text-sm">{s.neededToday} {s.unit}</TableCell>
                      <TableCell className="text-sm">{s.onHand} {s.unit}</TableCell>
                      <TableCell className={`text-sm ${s.afterToday < 0 ? "text-status-danger" : ""}`}>
                        {s.afterToday} {s.unit}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">
            Amenities and linen are ordinary stock, counted in the same ledger as the
            kitchen. Reordering goes through Purchasing like any other buy.
          </p>
          <RoomUsePanel rooms={board.map((b) => ({ roomId: b.roomId, roomNumber: b.roomNumber }))} />
        </TabsContent>
      </Tabs>

      <InspectDialog row={inspecting} onClose={() => setInspecting(null)} onDone={load} />
      <BookDialog open={booking} rooms={board} people={people}
                  onClose={() => setBooking(false)} onDone={load} />
      <OutOfServiceDialog row={outOfService} onClose={() => setOutOfService(null)} onDone={load} />
      {proposal && (
        <SheetReviewDialog plan={proposal.plan} attendants={proposal.attendants}
          onClose={() => setProposal(null)} onPublish={publishProposal} />
      )}
    </div>
  );
}

function RoomActions({ row, onFinish, onInspect, onOutOfService }: {
  row: BoardRow; onFinish: () => void; onInspect: () => void; onOutOfService: () => void;
}) {
  if (row.state === "OUT_OF_SERVICE") return <span className="text-xs text-muted-foreground">—</span>;
  if (row.state === "CLEAN") {
    return <Button size="sm" variant="outline" onClick={onInspect}>Inspect</Button>;
  }
  if (row.taskId) {
    return <Button size="sm" variant="outline" onClick={onFinish}>Mark clean</Button>;
  }
  return <Button size="sm" variant="ghost" onClick={onOutOfService}>Out of service</Button>;
}

function Stat({ label, value, hint, danger }: {
  label: string; value: number; hint: string; danger?: boolean;
}) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className={`text-2xl font-semibold ${danger && value > 0 ? "text-status-danger" : ""}`}>
          {value}
        </div>
        <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  );
}

function Loading() {
  return <p className="py-12 text-center text-sm text-muted-foreground">Loading…</p>;
}


function InspectDialog({ row, onClose, onDone }: {
  row: BoardRow | null; onClose: () => void; onDone: () => Promise<void>;
}) {
  const [lists, setLists] = useState<Checklist[] | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [passed, setPassed] = useState(true);
  const [score, setScore] = useState("95");
  const [findings, setFindings] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPassed(true); setScore("95"); setFindings(""); setAnswers({});
    if (row) fetchActiveInspectionChecklists().then(setLists).catch(() => setLists([]));
  }, [row]);
  if (!row || !row.taskId) return null;

  const list = lists ? checklistFor(lists, row.roomTypeId) : null;
  const a = list ? assess(list, answers) : null;
  // With a checklist, the answers decide: nothing can pass over a failed
  // critical item, and the database refuses it anyway.
  const passing = a ? passed && a.canPass : passed;
  const answer = (key: string, patch: Partial<Answers[string]>) =>
    setAnswers((x) => ({ ...x, [key]: { passed: x[key]?.passed ?? null, note: x[key]?.note ?? "", ...patch } }));

  async function save() {
    setSaving(true);
    try {
      if (list) {
        const r = await inspectWithChecklist({
          taskId: row!.taskId!, passed: passing, checklistId: list.id, answers, findings: findings.trim() || null,
        });
        const extra = [r.followUpTask && "a new cleaning task was added for today",
          r.workOrders > 0 && `${r.workOrders} maintenance job${r.workOrders === 1 ? "" : "s"} raised`].filter(Boolean).join(", ");
        toast.success(passing ? "Passed. The room is sellable." : "Sent back to be done again.", extra ? { description: extra } : undefined);
      } else {
        await inspectHousekeepingTask({
          taskId: row!.taskId!, passed,
          score: score ? Number(score) : null,
          findings: findings.trim() || null,
        });
        toast.success(passed ? "Passed. The room is sellable." : "Sent back to be done again.");
      }
      onClose();
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not record the inspection");
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Inspect room {row.roomNumber}</DialogTitle>
          <DialogDescription>
            Cleaned by {row.attendant ?? "somebody"}. A pass makes the room sellable; a
            failure sends it back rather than leaving it sitting as done.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {list && a && (
            <div className="space-y-2" data-testid="inspection-checklist">
              <p className="text-xs text-muted-foreground">{list.name}, version {list.version}</p>
              <ul className="divide-y rounded-md border">
                {list.items.map((i) => {
                  const v = answers[i.key];
                  return (
                    <li key={i.key} className="space-y-1 p-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="flex-1 text-sm">
                          {i.label}
                          {i.critical && <span className="ml-1 text-xs text-status-danger">critical</span>}
                          {i.maintenance && <span className="ml-1 text-xs text-muted-foreground">maintenance</span>}
                        </span>
                        <Button size="sm" variant={v?.passed === true ? "default" : "outline"}
                                aria-pressed={v?.passed === true} onClick={() => answer(i.key, { passed: true })}>OK</Button>
                        <Button size="sm" variant={v?.passed === false ? "destructive" : "outline"}
                                aria-pressed={v?.passed === false} onClick={() => answer(i.key, { passed: false })}>Not OK</Button>
                      </div>
                      {v?.passed === false && (
                        <Input aria-label={`What is wrong: ${i.label}`} placeholder="What is wrong"
                               value={v.note} onChange={(e) => answer(i.key, { note: e.target.value })} />
                      )}
                    </li>
                  );
                })}
              </ul>
              <p className="text-sm">
                {a.unanswered > 0 ? `${a.unanswered} still to answer.` : `Score ${a.score}.`}
                {a.criticalFailed.length > 0 && " A critical item failed, so the room cannot pass."}
                {a.maintenanceFailed.length > 0 && ` ${a.maintenanceFailed.length} maintenance job${a.maintenanceFailed.length === 1 ? "" : "s"} will be raised.`}
              </p>
            </div>
          )}
          <div className="flex gap-2">
            <Button variant={passing ? "default" : "outline"} disabled={!!a && !a.canPass} onClick={() => setPassed(true)}>
              Pass
            </Button>
            <Button variant={!passing ? "default" : "outline"} onClick={() => setPassed(false)}>
              Fail
            </Button>
          </div>
          {!list && (
            <div>
              <Label htmlFor="insp-score">Score</Label>
              <Input id="insp-score" inputMode="numeric" value={score}
                     onChange={(e) => setScore(e.target.value)} />
            </div>
          )}
          <div>
            <Label htmlFor="insp-findings">
              Findings {!passing && !list && <span className="text-status-danger">(required)</span>}
              {list && <span className="text-muted-foreground"> (optional; failed items are written in for you)</span>}
            </Label>
            <Textarea id="insp-findings" value={findings}
                      onChange={(e) => setFindings(e.target.value)} />
            {!passing && !list && (
              <p className="mt-1 text-xs text-muted-foreground">
                A failure with no finding is not something an attendant can act on, and it
                is not evidence either.
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || (!!a && a.unanswered > 0)}>Record it</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The venue's inspection checklists. Saving makes a new version and retires
 * the old one, so an inspection already made still reads as it was answered.
 */
function ChecklistEditor({ roomTypes }: { roomTypes: RoomTypeRow[] }) {
  const org = useAuthStore((s) => s.activeOrg);
  const [lists, setLists] = useState<Checklist[]>([]);
  const [editing, setEditing] = useState<{ familyId: string | null; name: string; roomTypeId: string | null; items: ChecklistItem[] } | null>(null);
  const [newLabel, setNewLabel] = useState("");
  const [saving, setSaving] = useState(false);

  const load = () => fetchActiveInspectionChecklists().then(setLists).catch(() => setLists([]));
  useEffect(() => { void load(); }, []);

  async function save() {
    if (!org || !editing) return;
    setSaving(true);
    try {
      await saveInspectionChecklist(org.id, editing);
      toast.success("Saved as a new version");
      setEditing(null);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save the checklist"); }
    finally { setSaving(false); }
  }

  const typeName = (id: string | null) => (id ? roomTypes.find((t) => t.id === id)?.name ?? "a room type" : "every room");
  const setItem = (k: string, patch: Partial<ChecklistItem>) =>
    setEditing((e) => e && { ...e, items: e.items.map((i) => (i.key === k ? { ...i, ...patch } : i)) });

  return (
    <Card className="mt-4">
      <CardHeader><CardTitle className="text-base">Inspection checklists</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        {!editing && (
          <>
            <ul className="space-y-1 text-sm">
              {lists.map((l) => (
                <li key={l.id} className="flex items-center gap-2">
                  <span className="font-medium">{l.name}</span>
                  <span className="text-muted-foreground">for {typeName(l.roomTypeId)} · version {l.version} · {l.items.length} items</span>
                  <Button size="sm" variant="outline" className="ml-auto"
                          onClick={() => setEditing({ familyId: l.familyId, name: l.name, roomTypeId: l.roomTypeId, items: l.items })}>Edit</Button>
                </li>
              ))}
            </ul>
            <Button size="sm" variant="outline" onClick={() => setEditing({ familyId: null, name: "", roomTypeId: null, items: [] })}>
              New checklist
            </Button>
          </>
        )}
        {editing && (
          <div className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor="cl-name">Name</Label>
                <Input id="cl-name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} />
              </div>
              <div>
                <Label htmlFor="cl-type">For</Label>
                <select id="cl-type" className="h-9 w-full rounded-md border bg-background px-2 text-sm"
                        value={editing.roomTypeId ?? ""} onChange={(e) => setEditing({ ...editing, roomTypeId: e.target.value || null })}>
                  <option value="">Every room</option>
                  {roomTypes.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
              </div>
            </div>
            <ul className="divide-y rounded-md border">
              {editing.items.map((i) => (
                <li key={i.key} className="flex flex-wrap items-center gap-3 p-2 text-sm">
                  <Input aria-label="Item" className="min-w-48 flex-1" value={i.label} onChange={(e) => setItem(i.key, { label: e.target.value })} />
                  <label className="flex items-center gap-1"><input type="checkbox" checked={i.critical} onChange={(e) => setItem(i.key, { critical: e.target.checked })} />Critical</label>
                  <label className="flex items-center gap-1"><input type="checkbox" checked={i.maintenance} onChange={(e) => setItem(i.key, { maintenance: e.target.checked })} />Maintenance</label>
                  <Button size="sm" variant="ghost" onClick={() => setEditing({ ...editing, items: editing.items.filter((x) => x.key !== i.key) })}>Remove</Button>
                </li>
              ))}
            </ul>
            <div className="flex gap-2">
              <Input aria-label="New item" placeholder="Add an item" value={newLabel} onChange={(e) => setNewLabel(e.target.value)} />
              <Button variant="outline" disabled={!newLabel.trim()} onClick={() => {
                setEditing({ ...editing, items: [...editing.items, { key: keyFor(newLabel, editing.items.map((x) => x.key)), label: newLabel.trim(), critical: false, maintenance: false }] });
                setNewLabel("");
              }}>Add</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              A critical item that fails fails the room. A maintenance item that fails raises a job for Maintenance.
              Saving keeps the old version, so past inspections still show what they were answered against.
            </p>
            <div className="flex gap-2">
              <Button onClick={save} disabled={saving || !editing.name.trim() || editing.items.length === 0}>Save as a new version</Button>
              <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SheetReviewDialog({ plan, attendants, onClose, onPublish }: {
  plan: SheetProposal; attendants: AttendantLike[]; onClose: () => void;
  onPublish: (tasks: ProposedTask[], unassignedCount: number) => Promise<void>;
}) {
  const [tasks, setTasks] = useState<ProposedTask[]>(plan.tasks);
  const [saving, setSaving] = useState(false);
  const minutesFor = (id: string) => (attendants.find((a) => a.employeeId === id)?.minutesAssigned ?? 0)
    + tasks.filter((t) => t.employeeId === id).reduce((n, t) => n + t.standardMinutes, 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Today's sheets: suggested split</DialogTitle>
          <DialogDescription>
            Balanced on cleaning minutes within each person's rostered time, so a departure counts for more than a
            stayover. Move a room if you know better. Nobody is told until you publish.
          </DialogDescription>
        </DialogHeader>
        <ul className="space-y-1 text-sm" aria-label="Minutes per attendant">
          {attendants.map((a) => {
            const m = minutesFor(a.employeeId);
            return (
              <li key={a.employeeId} className={m > a.minutesRostered ? "text-destructive" : ""}>
                {a.name}: {m} of {a.minutesRostered} min{m > a.minutesRostered ? " (over their rota; the database will refuse the extra rooms)" : ""}
              </li>
            );
          })}
        </ul>
        <Table>
          <TableHeader><TableRow><TableHead>Room</TableHead><TableHead>Clean</TableHead><TableHead>Attendant</TableHead></TableRow></TableHeader>
          <TableBody>
            {tasks.map((t, i) => (
              <TableRow key={t.roomId}>
                <TableCell>{t.roomNumber}</TableCell>
                <TableCell className="text-xs">{t.kind.toLowerCase().replace("_", " ")} · {t.standardMinutes} min</TableCell>
                <TableCell>
                  <select aria-label={`Attendant for room ${t.roomNumber}`} className="h-8 rounded-md border bg-background px-2 text-sm"
                    value={t.employeeId}
                    onChange={(e) => {
                      const a = attendants.find((x) => x.employeeId === e.target.value)!;
                      setTasks((ts) => ts.map((x, j) => (j === i ? { ...x, employeeId: a.employeeId, attendantName: a.name } : x)));
                    }}>
                    {attendants.map((a) => <option key={a.employeeId} value={a.employeeId}>{a.name}</option>)}
                  </select>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {plan.unassigned.length > 0 && (
          <p className="text-sm text-muted-foreground">
            Not assigned: {plan.unassigned.map((u) => `${u.roomNumber} (${u.reason})`).join(", ")}.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button disabled={saving} onClick={async () => { setSaving(true); try { await onPublish(tasks, plan.unassigned.length); } finally { setSaving(false); } }}>
            Publish {tasks.length} room{tasks.length === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function OutOfServiceDialog({ row, onClose, onDone }: {
  row: BoardRow | null; onClose: () => void; onDone: () => Promise<void>;
}) {
  const [reason, setReason] = useState("");
  const [broken, setBroken] = useState(true);
  const [saving, setSaving] = useState(false);
  useEffect(() => { setReason(""); setBroken(true); }, [row]);
  if (!row) return null;

  async function save() {
    setSaving(true);
    try {
      await setRoomState(row!.roomId, "OUT_OF_SERVICE", reason.trim(), broken);
      toast.success(broken ? "Out of order" : "Out of service");
      onClose();
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Refused");
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Take room {row.roomNumber} out of service</DialogTitle>
          <DialogDescription>
            A room out of service says why. "Out of order" with no reason is how a room
            stays unsellable for three weeks and nobody remembers what for.
          </DialogDescription>
        </DialogHeader>
        <fieldset className="space-y-1 text-sm">
          <legend className="font-medium">Which</legend>
          <label className="flex items-start gap-2">
            <input type="radio" name="oos-kind" checked={broken} onChange={() => setBroken(true)} />
            <span><strong>Out of order</strong>: something is broken and needs fixing before the room can be sold.</span>
          </label>
          <label className="flex items-start gap-2">
            <input type="radio" name="oos-kind" checked={!broken} onChange={() => setBroken(false)} />
            <span><strong>Out of service</strong>: held back on purpose, such as a deep clean or a closed floor.</span>
          </label>
        </fieldset>
        <div>
          <Label htmlFor="oos-reason">Why</Label>
          <Textarea id="oos-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || reason.trim() === ""}>Confirm</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BookDialog({ open, rooms, people, onClose, onDone }: {
  open: boolean; rooms: BoardRow[]; people: { id: string; name: string }[];
  onClose: () => void; onDone: () => Promise<void>;
}) {
  const [description, setDescription] = useState("");
  const [roomId, setRoomId] = useState("");
  const [finder, setFinder] = useState("");
  const [storage, setStorage] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) { setDescription(""); setRoomId(""); setFinder(""); setStorage(""); }
  }, [open]);
  if (!open) return null;

  async function save() {
    setSaving(true);
    try {
      const id = await bookLostProperty({
        description: description.trim(),
        foundInRoomId: roomId || null,
        foundByEmployeeId: finder || null,
        storageRef: storage.trim() || null,
      });
      if (photo) {
        try { await attachLostPropertyImage(id, photo, "found"); }
        catch (e) { toast.error("Booked in, but the photo was not saved", { description: e instanceof Error ? e.message : String(e) }); }
      }
      toast.success("Booked in");
      onClose();
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not book it in");
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Book an item in</DialogTitle>
          <DialogDescription>
            It gets a reference and a ninety day hold from today.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="lf-desc">What it is</Label>
            <Input id="lf-desc" value={description}
                   onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="lf-room">Found in</Label>
            <select id="lf-room" className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                    value={roomId} onChange={(e) => setRoomId(e.target.value)}>
              <option value="">Not a guest room</option>
              {rooms.map((r) => (
                <option key={r.roomId} value={r.roomId}>Room {r.roomNumber}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="lf-finder">Found by</Label>
            <select id="lf-finder" className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm"
                    value={finder} onChange={(e) => setFinder(e.target.value)}>
              <option value="">Not recorded</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <Label htmlFor="lf-store">Where it is stored</Label>
            <Input id="lf-store" value={storage} onChange={(e) => setStorage(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="lf-photo">Photo of the item</Label>
            <Input id="lf-photo" type="file" accept="image/*" capture="environment"
              onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving || description.trim() === ""}>Book it in</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function LostPhotos({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-1">
      <button type="button" className="text-xs underline" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {open ? "Hide photos" : "Photos"}
      </button>
      {open && <div className="mt-2"><AttachmentGallery parentType="LOST_PROPERTY" parentId={id} /></div>}
    </div>
  );
}

function LostPropertyHold({ onChanged }: { onChanged: () => Promise<void> }) {
  const orgId = useOrgId();
  const org = orgId ? { id: orgId } : null;
  const [days, setDays] = useState<number | null>(null);
  const [draft, setDraft] = useState("");
  useEffect(() => {
    if (!org) return;
    void fetchLostPropertyHoldDays(org.id).then((d) => { setDays(d); setDraft(String(d)); }).catch(() => setDays(null));
  }, [orgId]);
  if (!org || days === null) return null;
  const n = Number(draft);
  return (
    <div className="mb-3 flex flex-wrap items-end gap-2 text-sm">
      <div>
        <Label htmlFor="lf-hold">Hold found items for (days)</Label>
        <Input id="lf-hold" type="number" min={1} max={3650} className="h-8 w-24" value={draft} onChange={(e) => setDraft(e.target.value)} />
      </div>
      <Button size="sm" variant="outline" disabled={!Number.isInteger(n) || n < 1 || n > 3650 || n === days}
        onClick={async () => {
          try { await setLostPropertyHoldDays(org.id, n); setDays(n); toast.success(`Items found from now on are held ${n} days`); await onChanged(); }
          catch (e) { toast.error("Not changed", { description: e instanceof Error ? e.message : String(e) }); }
        }}>Save</Button>
      <span className="text-xs text-muted-foreground">Applies to items booked in from now on; items already held keep their date.</span>
    </div>
  );
}

function ReleaseButton({ item, onDone }: {
  item: LostPropertyRow; onDone: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState("");
  const [note, setNote] = useState("");
  const [proof, setProof] = useState<File | null>(null);
  const [proofKind, setProofKind] = useState<"signature" | "photo">("signature");
  const [saving, setSaving] = useState(false);

  async function save(status: "RETURNED" | "DISPOSED" | "DONATED") {
    setSaving(true);
    try {
      // Gap Brief §4.3: a return needs the claimant's name and a signature or
      // photo. The image is attached to this item first; the database checks it.
      const releaseProofId = status === "RETURNED" && proof
        ? await attachLostPropertyImage(item.id, proof, proofKind === "signature" ? "claimant's signature" : "handover photo")
        : null;
      await releaseLostProperty({
        id: item.id, status, releaseProofId,
        releasedTo: to.trim() || null, releaseNote: note.trim() || null,
      });
      toast.success("Recorded");
      setOpen(false);
      await onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Refused");
    } finally { setSaving(false); }
  }

  return (
    <>
      <Button size="sm" variant="outline" onClick={() => setOpen(true)}>Release</Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Release {item.reference}</DialogTitle>
              <DialogDescription>{item.description}</DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <Label htmlFor="rel-to">Returned to</Label>
                <Input id="rel-to" value={to} onChange={(e) => setTo(e.target.value)}
                       placeholder="Name, and how they were identified" />
              </div>
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Proof of handover (needed to return it)</legend>
                <div className="flex gap-4 text-sm">
                  <label className="flex items-center gap-1"><input type="radio" checked={proofKind === "signature"}
                    onChange={() => { setProofKind("signature"); setProof(null); }} />Signature</label>
                  <label className="flex items-center gap-1"><input type="radio" checked={proofKind === "photo"}
                    onChange={() => { setProofKind("photo"); setProof(null); }} />Photo</label>
                </div>
                {proofKind === "signature"
                  ? (proof
                      ? <p className="text-xs">Signature taken. <button type="button" className="underline" onClick={() => setProof(null)}>Sign again</button></p>
                      : <SignaturePad label="The claimant signs here" onDone={(png) => setProof(png)} />)
                  : <Input type="file" accept="image/*" capture="environment" aria-label="Photo of the handover"
                      onChange={(e) => setProof(e.target.files?.[0] ?? null)} />}
              </fieldset>
              <div>
                <Label htmlFor="rel-note">Note</Label>
                <Textarea id="rel-note" value={note} onChange={(e) => setNote(e.target.value)} />
                <p className="mt-1 text-xs text-muted-foreground">
                  Held until {item.holdUntil}. Disposing before then needs a reason here.
                </p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => void save("DISPOSED")} disabled={saving}>
                Dispose
              </Button>
              <Button onClick={() => void save("RETURNED")} disabled={saving || to.trim() === "" || !proof}>
                Return to owner
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
