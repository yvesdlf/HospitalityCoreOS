// INC-002: comments and mentions (0254). Read and written as the record is.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export type CommentEntity = "RECIPE" | "PURCHASE_ORDER" | "INCIDENT";

export interface RecordComment {
  id: string; body: string; mentions: string[]; authorEmail: string | null; createdAt: string;
}

export async function fetchComments(entityType: CommentEntity, entityId: string): Promise<RecordComment[]> {
  const { data, error } = await requireSupabase().from("record_comments")
    .select("id, body, mentions, author_email, created_at")
    .eq("entity_type", entityType).eq("entity_id", entityId).order("created_at");
  if (error) fail("fetchComments", error);
  return ((data ?? []) as any[]).map((r) => ({
    id: r.id, body: r.body, mentions: r.mentions ?? [], authorEmail: r.author_email ?? null, createdAt: r.created_at,
  }));
}

export async function addComment(orgId: string, entityType: CommentEntity, entityId: string, body: string, mentions: string[]): Promise<void> {
  const { error } = await requireSupabase().from("record_comments")
    .insert({ org_id: orgId, entity_type: entityType, entity_id: entityId, body, mentions });
  if (error) fail("addComment", error);
}
