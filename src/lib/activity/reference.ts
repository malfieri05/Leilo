import { CALL_OUTCOMES, fetchCallOutcomes, readOwners, type HubSpotOwner } from "@/lib/activity/hubspot-read";
import { ensureSchema, getSql, leiloOrganizationId, type Sql } from "@/lib/db";

type Kind = "owner" | "call_outcome";
type Entry = { id: string; name: string; email: string | null };

/**
 * Copies HubSpot owners and call outcomes into hubspot_reference with the read-only sync token. Runs from the refresh
 * after syncs and deploys, at most once an hour. A list HubSpot does not return in full is left as it was.
 */
export async function refreshHubSpotReference(sql: Sql, organizationId: string, token: string) {
  const [owners, outcomes] = await Promise.all([
    readOwners(token).catch(() => [] as HubSpotOwner[]),
    fetchCallOutcomes(token).catch(() => null),
  ]);
  const saved = { owners: 0, outcomes: 0 };
  if (owners.length) saved.owners = await replaceKind(sql, organizationId, "owner", owners);
  if (outcomes?.length) {
    const entries = outcomes.map((outcome) => ({ id: outcome.id, name: outcome.label, email: null }));
    saved.outcomes = await replaceKind(sql, organizationId, "call_outcome", entries);
  }
  return saved;
}

/** HubSpot owners as of the last sync. Empty until a sync has copied them. */
export async function storedOwners(): Promise<HubSpotOwner[]> {
  const rows = await readKind("owner");
  return rows.map((row) => ({ id: row.id, name: row.name, email: row.email }));
}

/** Call outcomes as of the last sync, else the standard set. */
export async function storedCallOutcomes(): Promise<{ id: string; label: string }[]> {
  const rows = await readKind("call_outcome");
  return rows.length ? rows.map((row) => ({ id: row.id, label: row.name })) : CALL_OUTCOMES;
}

async function readKind(kind: Kind): Promise<Entry[]> {
  const sql = getSql();
  if (!sql) return [];
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const rows = await sql`
    SELECT external_id, name, email FROM hubspot_reference
    WHERE organization_id = ${organizationId} AND kind = ${kind}
    ORDER BY position, external_id
  `;
  return rows.map((row) => ({
    id: String(row.external_id),
    name: String(row.name),
    email: typeof row.email === "string" ? row.email : null,
  }));
}

async function replaceKind(sql: Sql, organizationId: string, kind: Kind, entries: Entry[]) {
  const payload = JSON.stringify(entries.map((entry, position) => ({ ...entry, position })));
  const rows = await sql.query(
    `WITH incoming AS (
       SELECT * FROM jsonb_to_recordset($3::jsonb) AS v(id text, name text, email text, position int)
     ),
     gone AS (
       DELETE FROM hubspot_reference r
       WHERE r.organization_id = $1 AND r.kind = $2 AND NOT EXISTS (SELECT 1 FROM incoming i WHERE i.id = r.external_id)
     )
     INSERT INTO hubspot_reference (organization_id, kind, external_id, name, email, position, updated_at)
     SELECT $1, $2, id, name, email, position, now() FROM incoming
     ON CONFLICT (organization_id, kind, external_id)
     DO UPDATE SET name = EXCLUDED.name, email = EXCLUDED.email, position = EXCLUDED.position, updated_at = now()
     RETURNING 1`,
    [organizationId, kind, payload],
  );
  return rows.length;
}
