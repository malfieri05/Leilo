import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";

export async function persistHeyreachWebhookEvent(
  eventId: string,
  eventType: string,
  payload: Record<string, unknown>,
) {
  if (!hasDatabase()) return;
  const sql = getSql();
  if (!sql) return;

  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  await sql.query(
    `INSERT INTO heyreach_webhook_events (organization_id, event_id, event_type, payload)
     VALUES ($1, $2, $3, $4::jsonb)
     ON CONFLICT (event_id) DO NOTHING`,
    [organizationId, eventId, eventType, JSON.stringify(payload)],
  );
}