import type { Sql } from "@/lib/db";
import { ensureSchema, getSql, leiloOrganizationId } from "@/lib/db";
import { APP_MARKER } from "@/lib/activity/constants";
import {
  ACTIVITY_TYPES,
  ActivityScopeError,
  previewText,
  readAssociations,
  readContactDetails,
  searchActivities,
  type ActivityType,
  type RawActivity,
} from "@/lib/activity/hubspot-read";
import { hubspotAccessToken } from "@/lib/sources/hubspot-api";
import { listHubSpotOwners } from "@/lib/sources/hubspot-tickets";

const DAY = 864e5;
const WINDOW_DAYS = 14;
const RETENTION_DAYS = 365;
const FULL_SYNC_EVERY_DAYS = 7;

export type ActivitySyncResult = {
  ok: boolean;
  mode: "full" | "incremental";
  activities: number;
  linked: number;
  perType: Record<string, number>;
  skippedTypes: { type: ActivityType; reason: string }[];
  contacts: number;
  contactCompanies: number;
  note: string;
};

async function getState(sql: Sql, organizationId: string, key: string) {
  const rows = (await sql.query(`SELECT value FROM activity_sync_state WHERE organization_id = $1 AND key = $2`, [
    organizationId,
    key,
  ])) as { value: string | null }[];
  return rows[0]?.value ?? null;
}

async function setState(sql: Sql, organizationId: string, key: string, value: string) {
  await sql.query(
    `INSERT INTO activity_sync_state (organization_id, key, value) VALUES ($1, $2, $3)
     ON CONFLICT (organization_id, key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [organizationId, key, value],
  );
}

function windows(from: Date, now: Date) {
  const out: { from: Date; to: Date | null }[] = [];
  for (let start = from.getTime(); start < now.getTime(); start += WINDOW_DAYS * DAY) {
    const end = start + WINDOW_DAYS * DAY;
    out.push({ from: new Date(start), to: end >= now.getTime() ? null : new Date(end) });
  }
  return out;
}

function chunk<T>(rows: T[], size: number) {
  const out: T[][] = [];
  for (let index = 0; index < rows.length; index += size) out.push(rows.slice(index, index + size));
  return out;
}

async function saveActivities(
  sql: Sql,
  organizationId: string,
  rows: RawActivity[],
  companies: Map<string, string[]>,
  owners: Map<string, string>,
) {
  const linked = rows.filter((row) => (companies.get(`${row.type}:${row.id}`) ?? []).length > 0);
  for (const group of chunk(linked, 300)) {
    const records = group.map((row) => {
      const body = previewText(row.body, 600);
      return {
        t: row.type,
        id: row.id,
        at: row.occurredAt,
        owner: row.ownerId,
        ownerName: row.ownerId ? (owners.get(row.ownerId) ?? null) : null,
        title: row.title ? previewText(row.title, 200) : null,
        body: body || null,
        status: row.status,
        dir: row.direction,
        due: row.dueAt,
        app: (row.body ?? "").includes(APP_MARKER),
      };
    });
    await sql.query(
      `INSERT INTO hubspot_activities (organization_id, activity_type, external_id, occurred_at, owner_id, owner_name,
                                       title, body_preview, status, direction, due_at, created_by_app, synced_at)
       SELECT $1::uuid, v.t, v.id, v.at::timestamptz, v.owner, v."ownerName", v.title, v.body, v.status, v.dir,
              v.due::timestamptz, v.app, now()
         FROM jsonb_to_recordset($2::jsonb) AS v(t text, id text, at text, owner text, "ownerName" text, title text,
                                                 body text, status text, dir text, due text, app boolean)
       ON CONFLICT (organization_id, activity_type, external_id) DO UPDATE SET
         occurred_at = EXCLUDED.occurred_at, owner_id = EXCLUDED.owner_id, owner_name = EXCLUDED.owner_name,
         title = EXCLUDED.title, body_preview = EXCLUDED.body_preview, status = EXCLUDED.status,
         direction = EXCLUDED.direction, due_at = EXCLUDED.due_at, created_by_app = EXCLUDED.created_by_app,
         synced_at = now()`,
      [organizationId, JSON.stringify(records)],
    );
    const links = group.flatMap((row) =>
      (companies.get(`${row.type}:${row.id}`) ?? []).map((company) => ({ t: row.type, id: row.id, c: company })),
    );
    for (const part of chunk(links, 1000)) {
      await sql.query(
        `INSERT INTO hubspot_activity_companies (organization_id, activity_type, external_id, company_external_id)
         SELECT $1::uuid, v.t, v.id, v.c FROM jsonb_to_recordset($2::jsonb) AS v(t text, id text, c text)
         ON CONFLICT DO NOTHING`,
        [organizationId, JSON.stringify(part)],
      );
    }
  }
  return linked.length;
}

/** Put an item this app just created into our read copy, so the list shows it before the next sync. */
export async function saveCreatedActivity(
  sql: Sql,
  organizationId: string,
  item: {
    kind: "note" | "call" | "task";
    id: string;
    occurredAt: string;
    ownerId: string;
    ownerName: string | null;
    companyId: string;
    title: string | null;
    text: string;
    dueAt: string | null;
  },
) {
  const raw: RawActivity = {
    type: item.kind,
    id: item.id,
    occurredAt: item.occurredAt,
    ownerId: item.ownerId,
    title: item.title,
    body: `${item.text}\n${APP_MARKER}`,
    status: item.kind === "task" ? "NOT_STARTED" : null,
    direction: null,
    dueAt: item.dueAt,
  };
  await saveActivities(
    sql,
    organizationId,
    [raw],
    new Map([[`${item.kind}:${item.id}`, [item.companyId]]]),
    new Map(item.ownerName ? [[item.ownerId, item.ownerName]] : []),
  );
}

/** Last 12 months of notes, calls, emails, meetings and tasks, linked to companies. Read-only toward HubSpot. */
export async function syncActivity(options: { full?: boolean } = {}): Promise<ActivitySyncResult> {
  const sql = getSql();
  const token = hubspotAccessToken();
  const empty: ActivitySyncResult = {
    ok: false,
    mode: "incremental",
    activities: 0,
    linked: 0,
    perType: {},
    skippedTypes: [],
    contacts: 0,
    contactCompanies: 0,
    note: "",
  };
  if (!sql) return { ...empty, note: "The database is not connected." };
  if (!token) return { ...empty, note: "HUBSPOT_ACCESS_TOKEN is not set." };
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const now = new Date();
  const lastSync = await getState(sql, organizationId, "activity_last_sync");
  const lastFull = await getState(sql, organizationId, "activity_last_full");
  const fullDue = !lastFull || now.getTime() - new Date(lastFull).getTime() > FULL_SYNC_EVERY_DAYS * DAY;
  const full = options.full === true || fullDue || !lastSync;
  const modifiedSince = full ? null : new Date(new Date(lastSync!).getTime() - 2 * 3600e3);
  const since = new Date(now.getTime() - RETENTION_DAYS * DAY);
  const owners = await listHubSpotOwners(token);

  const result: ActivitySyncResult = { ...empty, mode: full ? "full" : "incremental" };
  for (const type of ACTIVITY_TYPES) {
    const rows: RawActivity[] = [];
    try {
      const parts = full || type === "task" ? windows(since, now) : [{ from: since, to: null }];
      for (const part of parts) rows.push(...(await searchActivities(token, type, part.from, part.to, modifiedSince)));
    } catch (error) {
      if (error instanceof ActivityScopeError) {
        result.skippedTypes.push({ type, reason: error.message });
        continue;
      }
      throw error;
    }
    const unique = [...new Map(rows.map((row) => [row.id, row])).values()];
    const companies = new Map<string, string[]>();
    const links = await readAssociations(token, `${type}s`, "companies", unique.map((row) => row.id));
    for (const row of unique) companies.set(`${type}:${row.id}`, links.get(row.id) ?? []);
    const linked = await saveActivities(sql, organizationId, unique, companies, owners);
    result.perType[type] = linked;
    result.activities += unique.length;
    result.linked += linked;
  }
  await sql.query(`DELETE FROM hubspot_activities WHERE organization_id = $1 AND occurred_at < $2`, [
    organizationId,
    since.toISOString(),
  ]);
  await sql.query(
    `DELETE FROM hubspot_activity_companies c WHERE c.organization_id = $1
        AND NOT EXISTS (SELECT 1 FROM hubspot_activities a WHERE a.organization_id = c.organization_id
                          AND a.activity_type = c.activity_type AND a.external_id = c.external_id)`,
    [organizationId],
  );

  const contacts = await syncContacts(sql, organizationId, token);
  result.contacts = contacts.contacts;
  result.contactCompanies = contacts.companies;
  await setState(sql, organizationId, "activity_last_sync", now.toISOString());
  if (full) await setState(sql, organizationId, "activity_last_full", now.toISOString());
  result.ok = true;
  const skipped = result.skippedTypes.map((entry) => `${entry.type}s skipped: ${entry.reason}`).join(" ");
  result.note = `${result.mode} activity sync: ${result.linked} activities linked to companies. ${contacts.note} ${skipped}`.trim();
  return result;
}

/** Up to three contacts per ordering company, parent, or distributor. Primary contact first. */
export async function syncContacts(sql: Sql, organizationId: string, token: string) {
  const companyRows = (await sql.query(
    `SELECT DISTINCT a.external_id FROM accounts a
      WHERE a.organization_id = $1 AND a.source = 'hubspot'
        AND (EXISTS (SELECT 1 FROM orders o WHERE o.account_id = a.id)
             OR lower(COALESCE(a.customer_type, '')) LIKE '%distributor%'
             OR EXISTS (SELECT 1 FROM accounts c WHERE c.parent_account_id = a.id))`,
    [organizationId],
  )) as { external_id: string }[];
  const companyIds = companyRows.map((row) => row.external_id);
  // Company to contact association type 2 is "Primary".
  const links = await readAssociations(token, "companies", "contacts", companyIds, 2);
  const picked = new Map<string, string[]>();
  for (const [company, contacts] of links) if (contacts.length) picked.set(company, contacts.slice(0, 3));
  const contactIds = [...new Set([...picked.values()].flat())];
  const details = await readContactDetails(token, contactIds);
  const records: { c: string; id: string; pos: number; name: string; email: string | null; phone: string | null; job: string | null }[] = [];
  for (const [company, ids] of picked) {
    let position = 0;
    for (const id of ids) {
      const contact = details.contacts.get(id);
      if (!contact) continue;
      records.push({ c: company, id, pos: position, name: contact.fullName, email: contact.email, phone: contact.phone, job: contact.jobTitle });
      position += 1;
    }
  }
  await sql.query(`DELETE FROM hubspot_company_contacts WHERE organization_id = $1`, [organizationId]);
  for (const group of chunk(records, 800)) {
    await sql.query(
      `INSERT INTO hubspot_company_contacts (organization_id, company_external_id, contact_external_id, position,
                                             full_name, email, phone, job_title)
       SELECT $1::uuid, v.c, v.id, v.pos, v.name, v.email, v.phone, v.job
         FROM jsonb_to_recordset($2::jsonb) AS v(c text, id text, pos int, name text, email text, phone text, job text)
       ON CONFLICT DO NOTHING`,
      [organizationId, JSON.stringify(group)],
    );
  }
  const note = details.emailSkipped
    ? "Contact email was skipped. Add crm.objects.contacts.sensitive.read.v2 to the read token to include it."
    : "";
  return { contacts: records.length, companies: picked.size, note };
}
