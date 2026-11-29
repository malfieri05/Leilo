import { persistSymboWebhookEvent, type SymboWebhookEnvelope } from "@/lib/symbo/persist-webhook";
import { symboWebhookSecret, verifySymboWebhookSignature } from "@/lib/symbo/verify-webhook";

export async function POST(request: Request) {
  const secret = symboWebhookSecret();
  if (!secret) {
    return Response.json({ error: "Symbo webhook is not configured." }, { status: 503 });
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-hmac-signature");
  if (!verifySymboWebhookSignature(rawBody, signature, secret)) {
    return Response.json({ error: "Invalid signature." }, { status: 401 });
  }

  let envelope: SymboWebhookEnvelope;
  try {
    envelope = JSON.parse(rawBody) as SymboWebhookEnvelope;
  } catch {
    return Response.json({ error: "Invalid JSON." }, { status: 400 });
  }

  try {
    await persistSymboWebhookEvent(envelope);
  } catch {
    // Acknowledge Symbo even if persistence fails — avoids noisy retries while we fix DB issues.
  }

  return Response.json({ ok: true, event_id: envelope.id ?? null }, { status: 200 });
}