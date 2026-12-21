import type { Sql } from "@/lib/db";
import { hubspotActivityRecordUrl } from "@/lib/hubspot-record-url";
import type { ActivityType } from "@/lib/activity/hubspot-read";

type Row = Record<string, unknown>;
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const str = (value: unknown) => (value == null ? "" : String(value));
const iso = (value: unknown) => (value instanceof Date ? value.toISOString() : str(value) || null);

export type ActivityItem = {
  type: ActivityType;
  id: string;
  occurredAt: string;
  owner: string | null;
  title: string | null;
  body: string | null;
  /** Task status, call outcome, or meeting outcome. */
  status: string | null;
  direction: string | null;
  dueAt: string | null;
  fromApp: boolean;
  /** An open task past its due date. */
  overdue: boolean;
  /** Which company the activity is on. Used to label the location on a chain account. */
  companyId: string;
  companyName: string | null;
  url: string | null;
};

export type ActivityFeed = {
  items: ActivityItem[];
  total: number;
  /** True once any email has been synced. False means the read token still lacks the email scope. */
  emailsSynced: boolean;
  lastSyncedAt: string | null;
};

/** Newest first, last 12 months, for the given HubSpot company ids. */
export async function loadActivityFeed(
  sql: Sql,
  organizationId: string,
  companyIds: string[],
  limit = 60,
): Promise<ActivityFeed> {
  const ids = [...new Set(companyIds.filter(Boolean))];
  if (!ids.length) return { items: [], total: 0, emailsSynced: false, lastSyncedAt: null };
  const [rows, meta] = await Promise.all([
    sql.query(
      // Start from the companies' own links. Checking every activity in the account for a link took 6 s on big chains.
      `WITH linked AS MATERIALIZED (
         SELECT l.activity_type, l.external_id, MIN(l.company_external_id) AS company_external_id
           FROM hubspot_activity_companies l
          WHERE l.organization_id = $1 AND l.company_external_id = ANY($2::text[])
          GROUP BY l.activity_type, l.external_id
       )
       SELECT a.activity_type, a.external_id, a.occurred_at, a.owner_name, a.title, a.body_preview, a.status,
              a.direction, a.due_at, a.created_by_app, c.company_external_id, acc.name AS company_name,
              (a.activity_type = 'task' AND COALESCE(a.status, '') <> 'COMPLETED' AND a.due_at < now()) AS overdue
         FROM linked c
         JOIN hubspot_activities a ON a.organization_id = $1 AND a.activity_type = c.activity_type
                                  AND a.external_id = c.external_id
         LEFT JOIN accounts acc ON acc.organization_id = a.organization_id AND acc.source = 'hubspot'
                               AND acc.external_id = c.company_external_id
        ORDER BY a.occurred_at DESC, a.activity_type, a.external_id
        LIMIT $3`,
      [organizationId, ids, limit],
    ),
    sql.query(
      `SELECT (SELECT COUNT(*) FROM hubspot_activities a
                WHERE a.organization_id = $1 AND EXISTS (
                  SELECT 1 FROM hubspot_activity_companies l
                   WHERE l.organization_id = a.organization_id AND l.activity_type = a.activity_type
                     AND l.external_id = a.external_id AND l.company_external_id = ANY($2::text[])))::int AS total,
              EXISTS (SELECT 1 FROM hubspot_activities WHERE organization_id = $1 AND activity_type = 'email') AS emails,
              (SELECT value FROM activity_sync_state WHERE organization_id = $1 AND key = 'activity_last_sync') AS last_sync`,
      [organizationId, ids],
    ),
  ]);
  const head = rowsOf(meta)[0] ?? {};
  return {
    items: rowsOf(rows).map((row) => {
      const type = str(row.activity_type) as ActivityType;
      return {
        type,
        id: str(row.external_id),
        occurredAt: iso(row.occurred_at) ?? "",
        owner: str(row.owner_name) || null,
        title: str(row.title) || null,
        body: str(row.body_preview) || null,
        status: str(row.status) || null,
        direction: str(row.direction) || null,
        dueAt: iso(row.due_at),
        fromApp: row.created_by_app === true,
        overdue: row.overdue === true,
        companyId: str(row.company_external_id),
        companyName: str(row.company_name) || null,
        url: hubspotActivityRecordUrl(type, str(row.external_id)),
      } satisfies ActivityItem;
    }),
    total: Number(head.total ?? 0),
    emailsSynced: head.emails === true,
    lastSyncedAt: head.last_sync ? str(head.last_sync) : null,
  };
}

export type CompanyContact = { id: string; name: string; email: string | null; phone: string | null; jobTitle: string | null; companyId: string };

/** Up to three contacts per company, primary first. Falls back to the older primary-contact copy. */
export async function loadCompanyContacts(sql: Sql, organizationId: string, companyIds: string[]): Promise<CompanyContact[]> {
  const ids = [...new Set(companyIds.filter(Boolean))];
  if (!ids.length) return [];
  const rows = rowsOf(
    await sql.query(
      `SELECT contact_external_id, company_external_id, full_name, email, phone, job_title
         FROM hubspot_company_contacts
        WHERE organization_id = $1 AND company_external_id = ANY($2::text[]) AND position < 3
        ORDER BY company_external_id, position`,
      [organizationId, ids],
    ),
  );
  const mapped = rows.map((row) => ({
    id: str(row.contact_external_id),
    companyId: str(row.company_external_id),
    name: str(row.full_name),
    email: str(row.email) || null,
    phone: str(row.phone) || null,
    jobTitle: str(row.job_title) || null,
  }));
  if (mapped.length) return mapped;
  const legacy = rowsOf(
    await sql.query(
      `SELECT external_id, company_external_id, full_name, email FROM hubspot_contacts
        WHERE organization_id = $1 AND company_external_id = ANY($2::text[]) ORDER BY full_name, external_id`,
      [organizationId, ids],
    ),
  );
  return legacy.map((row) => ({
    id: str(row.external_id),
    companyId: str(row.company_external_id),
    name: str(row.full_name),
    email: str(row.email) || null,
    phone: null,
    jobTitle: null,
  }));
}
