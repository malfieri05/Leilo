import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";
import { failedRun, type SyncStatus } from "@/lib/sync-status";

const NONE: SyncStatus = {
  hubspotAt: null,
  hubspotCompleteAt: null,
  hubspotFailedAt: null,
  hubspotError: null,
  activityAt: null,
  stockAt: null,
};

/** The header's sync times, from the same sync_runs rows Data Sources shows. Null when they cannot be read. */
export async function loadSyncStatus(): Promise<SyncStatus | null> {
  if (!hasDatabase()) return null;
  const sql = getSql();
  if (!sql) return null;
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const rows = (await sql.query(
      `WITH runs AS (
         SELECT c.source, c.partner, r.status, r.started_at, r.finished_at, r.message
         FROM sync_runs r
         JOIN source_connections c ON c.id = r.connection_id
         WHERE c.organization_id = $1 AND c.source IN ('hubspot', 'kehe')
       ),
       newest AS (SELECT * FROM runs WHERE source = 'hubspot' ORDER BY started_at DESC LIMIT 1)
       SELECT (SELECT MAX(finished_at) FROM runs WHERE source = 'hubspot' AND status = 'ok') AS hubspot_at,
              (SELECT MAX(finished_at) FROM runs
                WHERE source = 'hubspot' AND status = 'ok' AND message LIKE 'HubSpot incremental OK%') AS complete_at,
              (SELECT MAX(finished_at) FROM runs
                WHERE source = 'kehe' AND partner = 'stock-status' AND status = 'ok') AS stock_at,
              (SELECT value FROM activity_sync_state
                WHERE organization_id = $1 AND key = 'activity_last_sync') AS activity_at,
              (SELECT status FROM newest) AS run_status,
              (SELECT started_at FROM newest) AS run_started,
              (SELECT finished_at FROM newest) AS run_finished,
              (SELECT message FROM newest) AS run_message`,
      [organizationId],
    )) as Record<string, unknown>[];
    const row = rows[0];
    if (!row) return NONE;
    const started = iso(row.run_started);
    const failed = failedRun(
      started
        ? {
            status: String(row.run_status),
            startedAt: started,
            finishedAt: iso(row.run_finished),
            message: typeof row.run_message === "string" ? row.run_message : null,
          }
        : null,
      Date.now(),
    );
    return {
      hubspotAt: iso(row.hubspot_at),
      hubspotCompleteAt: iso(row.complete_at),
      hubspotFailedAt: failed?.at ?? null,
      hubspotError: failed?.message.slice(0, 200) ?? null,
      activityAt: iso(row.activity_at),
      stockAt: iso(row.stock_at),
    };
  } catch {
    return null;
  }
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "string" || !value) return null;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? new Date(stamp).toISOString() : null;
}
