// Signed webhooks (INT-002, 0217). Administrators only; RLS returns nothing
// to anybody else, and the secret is never a selectable column.
import { requireSupabase } from "@/lib/supabase";
import { fail } from "./_shared";

export const WEBHOOK_EVENTS = [
  { code: "purchase_order.approved", label: "A purchase order is approved" },
  { code: "goods_receipt.posted", label: "A delivery is booked in" },
  { code: "stock.below_reorder", label: "Stock falls below its reorder point" },
] as const;

export interface WebhookEndpoint {
  id: string;
  url: string;
  events: string[];
  description: string | null;
  active: boolean;
}

export interface WebhookDelivery {
  id: string;
  endpointId: string;
  event: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  responseCode: number | null;
  lastError: string | null;
  createdAt: string;
}

export async function fetchWebhookEndpoints(): Promise<WebhookEndpoint[]> {
  const { data, error } = await requireSupabase()
    .from("webhook_endpoints").select("id, url, events, description, active").order("created_at");
  if (error) fail("fetchWebhookEndpoints", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, url: r.url, events: r.events ?? [], description: r.description ?? null, active: !!r.active,
  }));
}

export async function addWebhookEndpoint(input: { url: string; events: string[]; description: string | null }): Promise<void> {
  const { error } = await requireSupabase().from("webhook_endpoints").insert(input);
  if (error) fail("addWebhookEndpoint", error);
}

export async function setWebhookEndpointActive(id: string, active: boolean): Promise<void> {
  const { error } = await requireSupabase().from("webhook_endpoints").update({ active }).eq("id", id);
  if (error) fail("setWebhookEndpointActive", error);
}

export async function deleteWebhookEndpoint(id: string): Promise<void> {
  const { error } = await requireSupabase().from("webhook_endpoints").delete().eq("id", id);
  if (error) fail("deleteWebhookEndpoint", error);
}

export async function revealWebhookSecret(id: string): Promise<string> {
  const { data, error } = await requireSupabase().rpc("webhook_secret", { p_endpoint: id });
  if (error) fail("revealWebhookSecret", error);
  return data as string;
}

export async function fetchWebhookDeliveries(limit = 50): Promise<WebhookDelivery[]> {
  const { data, error } = await requireSupabase()
    .from("webhook_deliveries")
    .select("id, endpoint_id, event, status, attempts, response_code, last_error, created_at")
    .order("created_at", { ascending: false }).limit(limit);
  if (error) fail("fetchWebhookDeliveries", error);
  return (data ?? []).map((r: any) => ({
    id: r.id, endpointId: r.endpoint_id, event: r.event, status: r.status, attempts: r.attempts,
    responseCode: r.response_code ?? null, lastError: r.last_error ?? null, createdAt: r.created_at,
  }));
}
