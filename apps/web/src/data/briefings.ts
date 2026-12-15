// INC-001: pre-shift briefings (0252). Read by every member; Handover writes.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export interface Briefing {
  id: string; businessUnitId: string | null; onDate: string; service: string;
  specials: string | null; offMenu: string | null; guests: string | null; events: string | null; notes: string | null;
  writtenByEmail: string | null; updatedAt: string;
}

export type BriefingInput = Omit<Briefing, "id" | "writtenByEmail" | "updatedAt">;

export async function fetchBriefings(onDate: string): Promise<Briefing[]> {
  const { data, error } = await requireSupabase().from("briefings").select("*").eq("on_date", onDate).order("service");
  if (error) fail("fetchBriefings", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, businessUnitId: r.business_unit_id ?? null, onDate: r.on_date, service: r.service ?? "",
    specials: r.specials ?? null, offMenu: r.off_menu ?? null, guests: r.guests ?? null, events: r.events ?? null,
    notes: r.notes ?? null, writtenByEmail: r.written_by_email ?? null, updatedAt: r.updated_at,
  }));
}

const toRow = (b: BriefingInput) => ({
  business_unit_id: b.businessUnitId, on_date: b.onDate, service: b.service,
  specials: b.specials, off_menu: b.offMenu, guests: b.guests, events: b.events, notes: b.notes,
});

export async function saveBriefing(orgId: string, id: string | null, b: BriefingInput): Promise<void> {
  const db = requireSupabase();
  const { error } = id
    ? await db.from("briefings").update(toRow(b)).eq("id", id)
    : await db.from("briefings").insert({ org_id: orgId, ...toRow(b) });
  if (error) fail("saveBriefing", error);
}

export async function deleteBriefing(id: string): Promise<void> {
  const { error } = await requireSupabase().from("briefings").delete().eq("id", id);
  if (error) fail("deleteBriefing", error);
}
