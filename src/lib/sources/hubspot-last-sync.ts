import { ensureSchema, getSql, hasDatabase, leiloOrganizationId } from "@/lib/db";

/** Last successful HubSpot sync, from the same sync_runs row Data Sources shows. */
export async function loadHubSpotLastSync(): Promise<string | null> {
  if (!hasDatabase()) return null;
  const sql = getSql();
  if (!sql) return null;
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const rows = await sql.query(
      `SELECT MAX(r.finished_at) AS finished_at
       FROM sync_runs r
       JOIN source_connections c ON c.id = r.connection_id
       WHERE c.organization_id = $1
         AND c.source = 'hubspot'
         AND r.status = 'ok'`,
      [organizationId],
    );
    const row = Array.isArray(rows) ? (rows[0] as { finished_at?: unknown } | undefined) : undefined;
    const value = row?.finished_at;
    if (value instanceof Date) return value.toISOString();
    if (typeof value === "string" && value) return value;
    return null;
  } catch {
    return null;
  }
}
