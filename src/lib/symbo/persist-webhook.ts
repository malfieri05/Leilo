import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";

export type SymboWebhookEnvelope = {
  id?: string;
  object?: string;
  description?: string;
  user_id?: string;
  created_at?: string;
  data?: unknown;
};

export async function persistSymboWebhookEvent(envelope: SymboWebhookEnvelope) {
  if (!hasDatabase()) return;
  const sql = getSql();
  if (!sql) return;
  const eventId = envelope.id?.trim();
  if (!eventId) return;

  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  await sql.query(
    `INSERT INTO symbo_webhook_events (organization_id, event_id, event_type, symbo_user_id, payload)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (event_id) DO NOTHING`,
    [
      organizationId,
      eventId,
      envelope.description ?? "unknown",
      envelope.user_id ?? null,
      JSON.stringify(envelope),
    ],
  );
}