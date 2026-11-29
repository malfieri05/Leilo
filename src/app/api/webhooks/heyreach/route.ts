import { persistHeyreachWebhookEvent } from "@/lib/heyreach/persist-webhook";
import {
  heyreachWebhookEventId,
  heyreachWebhookSecret,
  verifyHeyreachWebhookRequest,
} from "@/lib/heyreach/verify-webhook";

export async function POST(request: Request) {
  if (!heyreachWebhookSecret()) {
    return Response.json({ error: "HeyReach webhook is not configured." }, { status: 503 });
  }
  if (!verifyHeyreachWebhookRequest(request)) {
    return Response.json({ error: "Invalid webhook secret." }, { status: 401 });
  }

  const rawBody = await request.text();
  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const eventType =
    (typeof payload.event_type === "string" && payload.event_type) ||
    (typeof payload.eventType === "string" && payload.eventType) ||
    "unknown";
  const eventId = heyreachWebhookEventId(payload, rawBody);

  try {
    await persistHeyreachWebhookEvent(eventId, eventType, payload);
  } catch {
    // Acknowledge HeyReach even if persistence fails.
  }

  return Response.json({ ok: true, event_id: eventId }, { status: 200 });
}