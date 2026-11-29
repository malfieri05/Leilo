import { createHash } from "node:crypto";

export function heyreachWebhookSecret(): string | null {
  const value = process.env.HEYREACH_WEBHOOK_SECRET?.trim();
  return value || null;
}

/** HeyReach does not sign payloads; gate with ?secret= or X-Webhook-Secret. */
export function verifyHeyreachWebhookRequest(request: Request): boolean {
  const secret = heyreachWebhookSecret();
  if (!secret) return false;
  const url = new URL(request.url);
  if (url.searchParams.get("secret") === secret) return true;
  const header = request.headers.get("x-webhook-secret") ?? request.headers.get("X-Webhook-Secret");
  return header === secret;
}

export function heyreachWebhookEventId(payload: Record<string, unknown>, rawBody: string): string {
  const correlation = payload.correlation_id;
  if (typeof correlation === "string" && correlation.trim()) return correlation.trim();
  const eventType = payload.event_type;
  const timestamp = payload.timestamp;
  const seed = `${eventType ?? "event"}:${timestamp ?? ""}:${rawBody}`;
  return createHash("sha256").update(seed).digest("hex").slice(0, 48);
}