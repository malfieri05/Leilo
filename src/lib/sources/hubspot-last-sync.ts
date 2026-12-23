import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { connection } from "next/server";
import { generationState } from "@/lib/data-generation";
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

/** Tag on the saved sync times. Syncs, imports and the Sync button clear it. */
export const SYNC_STATUS_TAG = "sync-status";

type SyncRow = Record<string, unknown>;

/**
 * The header's sync times, from the same sync_runs rows Data Sources shows. Null when they cannot be read.
 * The rows are saved and shared (at most a minute old, and cleared by every sync), so a page load reads no database.
 */
export async function loadSyncStatus(): Promise<SyncStatus | null> {
  if (!hasDatabase()) return null;
  // Read at request time, never while the page frame is pre-built: the badge must show the current sync times.
  await connection();
  try {
    const [row, generation] = await Promise.all([savedSyncRow(), generationState().catch(() => null)]);
    if (!row) return { ...NONE, updating: generation?.building != null };
    return { ...toStatus(row), updating: generation?.building != null };
  } catch {
    return null;
  }
}

/** Call after anything that writes sync_runs, so the header shows the new times on the next page load. */
export function forgetSyncStatus() {
  revalidateTag(SYNC_STATUS_TAG, { expire: 0 });
}

async function savedSyncRow(): Promise<SyncRow | null> {
  "use cache: remote";
  cacheLife("minutes");
  cacheTag(SYNC_STATUS_TAG);
  const sql = getSql();
  if (!sql) return null;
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
  return rows[0] ? plain(rows[0]) : null;
}

/** Dates as text, so the saved row reads back the same. */
function plain(row: SyncRow): SyncRow {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]));
}

function toStatus(row: SyncRow): SyncStatus {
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
}

function iso(value: unknown): string | null {
  if (value instanceof Date) return value.toISOString();
  if (typeof value !== "string" || !value) return null;
  const stamp = Date.parse(value);
  return Number.isFinite(stamp) ? new Date(stamp).toISOString() : null;
}
