import { SALES_FOLLOW_UP } from "@/config/sales-follow-up";
import { activityWritesEnabled } from "@/lib/activity/write";
import type { Sql } from "@/lib/db";
import { parseDirectoryScope } from "@/lib/directory/params";
import { buildCtes } from "@/lib/directory/sql";
import { hubspotActivityRecordUrl, hubspotCompanyRecordUrl } from "@/lib/hubspot-record-url";
import type { IssueRow } from "@/lib/data-issues/detect";

type Row = Record<string, unknown>;
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const str = (value: unknown) => (value == null ? "" : String(value));
const day = (value: unknown) => str(value).slice(0, 10) || null;

export type FollowUps = {
  keyNoContact: IssueRow[];
  atRiskNoOutreach: IssueRow[];
  newNoContact: IssueRow[];
  overdueTasks: IssueRow[];
};

function shortcuts(path: string, id: string) {
  // The Log a call and Create follow-up task buttons exist only when HubSpot writing is on.
  if (!activityWritesEnabled()) return undefined;
  return [
    { label: "Log a call", href: `/${path}/${id}?activity=call` },
    { label: "Create follow-up task", href: `/${path}/${id}?activity=task` },
  ];
}

function daysBetween(from: string | null, to: string) {
  if (!from) return null;
  return Math.max(0, Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000));
}

/** Report-only. Reads our own copy of HubSpot activity. Nothing here writes anywhere. */
export async function loadFollowUps(sql: Sql, organizationId: string): Promise<FollowUps> {
  const today = new Date().toISOString().slice(0, 10);
  const { scope } = parseDirectoryScope({ range: "all" }, new Date());
  const ctes = buildCtes({ organizationId, scope, rootId: null, locationId: null });
  const contactSlot = `$${ctes.params.length + 1}`;
  const outreachSlot = `$${ctes.params.length + 2}`;
  const accounts = rowsOf(
    await sql.query(
      `${ctes.text},
       member AS (
         SELECT t.root_id, a.external_id
           FROM accounts a JOIN (
             SELECT a2.id, CASE WHEN a2.parent_account_id IS NULL THEN a2.id ELSE COALESCE(account_root_id(a2.id), a2.id) END AS root_id
               FROM accounts a2 WHERE a2.organization_id = $1 AND a2.source = 'hubspot'
           ) t ON t.id = a.id
          WHERE a.organization_id = $1 AND a.source = 'hubspot'
       ),
       last_touch AS (
         SELECT m.root_id,
                MAX(act.occurred_at) FILTER (WHERE act.activity_type = ANY(${contactSlot}::text[]) AND act.occurred_at <= now()) AS last_contact,
                MAX(act.occurred_at) FILTER (WHERE act.activity_type = ANY(${outreachSlot}::text[]) AND act.occurred_at <= now()) AS last_outreach
           FROM member m
           JOIN hubspot_activity_companies l ON l.organization_id = $1 AND l.company_external_id = m.external_id
           JOIN hubspot_activities act ON act.organization_id = l.organization_id
                                      AND act.activity_type = l.activity_type AND act.external_id = l.external_id
          GROUP BY m.root_id
       )
       SELECT ar.id::text AS id, ar.name, ar.hubspot_id, ar.status, ar.owner, ar.first_order::text AS first_order,
              ar.last_order::text AS last_order, lt.last_contact::text AS last_contact, lt.last_outreach::text AS last_outreach
         FROM acct_rows ar
         JOIN accounts x ON x.id = ar.id AND x.source = 'hubspot'
         LEFT JOIN last_touch lt ON lt.root_id = ar.id
        WHERE ar.status IN ('key', 'at-risk') OR ar.first_order >= (CURRENT_DATE - make_interval(days => ${SALES_FOLLOW_UP.newAccountWindowDays}))
        ORDER BY ar.name`,
      [...ctes.params, [...SALES_FOLLOW_UP.contactTypes], [...SALES_FOLLOW_UP.outreachTypes]],
    ),
  );

  const out: FollowUps = { keyNoContact: [], atRiskNoOutreach: [], newNoContact: [], overdueTasks: [] };
  const build = (row: Row, detail: string, since: string | null): IssueRow => ({
    id: str(row.id),
    name: str(row.name),
    hubspotId: str(row.hubspot_id) || null,
    hubspotUrl: hubspotCompanyRecordUrl(str(row.hubspot_id)),
    detail,
    fields: {
      Owner: str(row.owner) || null,
      "Days since last contact": daysBetween(day(row.last_contact), today),
      "Last contact": day(row.last_contact),
      "Last order": day(row.last_order),
      "Last outreach": day(row.last_outreach),
      "Days since last order": daysBetween(day(row.last_order), today),
      ...(since ? { Since: since } : {}),
    },
    actions: shortcuts("accounts", str(row.id)),
  });

  for (const row of accounts) {
    const lastContact = day(row.last_contact);
    const lastOutreach = day(row.last_outreach);
    const status = str(row.status);
    const firstOrder = day(row.first_order);
    if (status === "key") {
      const gap = daysBetween(lastContact, today);
      if (gap == null || gap >= SALES_FOLLOW_UP.keyAccountNoContactDays) {
        out.keyNoContact.push(
          build(row, lastContact ? `Key account. No logged contact for ${gap} days.` : "Key account. No logged contact in the last 12 months.", null),
        );
      }
    }
    if (status === "at-risk") {
      const gap = daysBetween(lastOutreach, today);
      if (gap == null || gap >= SALES_FOLLOW_UP.atRiskNoOutreachDays) {
        out.atRiskNoOutreach.push(
          build(row, lastOutreach ? `At-risk account. No outreach for ${gap} days.` : "At-risk account. No outreach in the last 12 months.", null),
        );
      }
    }
    if (firstOrder && daysBetween(firstOrder, today)! <= SALES_FOLLOW_UP.newAccountWindowDays) {
      if (!lastContact || lastContact < firstOrder) {
        out.newNoContact.push(build(row, `First order ${firstOrder}. No contact logged since.`, firstOrder));
      }
    }
  }

  const tasks = rowsOf(
    await sql.query(
      `SELECT act.external_id, act.title, act.due_at::text AS due, act.owner_name AS assignee,
              a.id::text AS account_id, a.name, a.external_id AS hubspot_id, NULLIF(btrim(a.owner_name), '') AS owner,
              (a.customer_type ILIKE '%distributor%') AS is_distributor,
              (SELECT MAX(act2.occurred_at)::text FROM hubspot_activity_companies l2
                 JOIN hubspot_activities act2 ON act2.organization_id = l2.organization_id AND act2.activity_type = l2.activity_type
                                             AND act2.external_id = l2.external_id
                WHERE l2.organization_id = a.organization_id AND l2.company_external_id = a.external_id
                  AND act2.activity_type = ANY($2::text[]) AND act2.occurred_at <= now()) AS last_contact,
              (SELECT MAX(o.ship_date)::text FROM orders o WHERE o.account_id = a.id AND o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0) AS last_order
         FROM hubspot_activities act
         JOIN LATERAL (
           SELECT l.company_external_id FROM hubspot_activity_companies l
            WHERE l.organization_id = act.organization_id AND l.activity_type = act.activity_type AND l.external_id = act.external_id
            ORDER BY l.company_external_id LIMIT 1
         ) c ON true
         JOIN accounts a ON a.organization_id = act.organization_id AND a.source = 'hubspot' AND a.external_id = c.company_external_id
        WHERE act.organization_id = $1 AND act.activity_type = 'task'
          AND COALESCE(act.status, '') <> 'COMPLETED'
          AND act.due_at < (now() - make_interval(days => ${SALES_FOLLOW_UP.overdueTaskGraceDays}))
          AND (lower(COALESCE(a.customer_type, '')) LIKE '%distributor%'
               OR EXISTS (SELECT 1 FROM orders o WHERE o.account_id = a.id AND o.source = 'hubspot')
               OR EXISTS (SELECT 1 FROM accounts ch WHERE ch.parent_account_id = a.id))
        ORDER BY act.due_at`,
      [organizationId, [...SALES_FOLLOW_UP.contactTypes]],
    ),
  );
  out.overdueTasks = tasks.map((row) => {
    const overdueDays = daysBetween(day(row.due), today);
    return {
      id: str(row.external_id),
      name: `${str(row.title) || "Task"} · ${str(row.name)}`,
      hubspotId: str(row.external_id) || null,
      hubspotUrl: hubspotActivityRecordUrl("task", str(row.external_id)),
      detail: `Task due ${day(row.due)} is ${overdueDays} days overdue.`,
      fields: {
        Company: str(row.name),
        Owner: str(row.owner) || null,
        "Days since last contact": daysBetween(day(row.last_contact), today),
        "Last contact": day(row.last_contact),
        "Last order": day(row.last_order),
        "Days overdue": overdueDays,
        "Due date": day(row.due),
        "Task assignee": str(row.assignee) || null,
        "Company link": hubspotCompanyRecordUrl(str(row.hubspot_id)),
      },
      // Distributor pages are addressed by one record per name, so only stores get the shortcut here.
      actions: row.is_distributor === true ? undefined : shortcuts("locations", str(row.account_id)),
    } satisfies IssueRow;
  });
  return out;
}
