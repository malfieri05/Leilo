import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { DSD_PARTNER_CONFIG } from "@/config/dsd-partners";
import type { Sql } from "@/lib/db";
import { isUuid } from "@/lib/directory/params";

export type SubjectType = "account" | "location" | "distributor";

export type Subject = {
  type: SubjectType;
  id: string;
  name: string;
  hubspotId: string | null;
  /** Owner of the HubSpot company, as the directory shows it. */
  ownerName: string | null;
  companies: { hubspotId: string; name: string }[];
  facts: { lastOrder: string | null; orders12m: number; revenue12m: number };
};

type Row = Record<string, unknown>;
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Row[]) : []);
const str = (value: unknown) => (value == null ? "" : String(value));

export function isSubjectType(value: unknown): value is SubjectType {
  return value === "account" || value === "location" || value === "distributor";
}

/**
 * Resolve a page subject to the HubSpot companies whose activity belongs on it. The client only ever sends the
 * subject type and its directory id. The company list always comes from our own database.
 */
export async function resolveSubject(sql: Sql, organizationId: string, type: SubjectType, id: string): Promise<Subject | null> {
  if (!isUuid(id)) return null;
  const base = rowsOf(
    await sql.query(
      `SELECT id::text AS id, name, external_id, NULLIF(btrim(owner_name), '') AS owner
         FROM accounts WHERE id = $2::uuid AND organization_id = $1 AND source = 'hubspot'`,
      [organizationId, id],
    ),
  )[0];
  if (!base) return null;
  let members: Row[];
  if (type === "account") {
    members = rowsOf(
      await sql.query(
        `WITH ${accountRootsCte()}
       SELECT a.id::text AS id, a.name, a.external_id FROM accounts a
          WHERE a.organization_id = $1 AND a.source = 'hubspot'
            AND (a.id = $2::uuid OR ${accountRootSql("a")} = $2::uuid)`,
        [organizationId, id],
      ),
    );
  } else if (type === "location") {
    members = [base];
  } else {
    const hubspotId = str(base.external_id);
    const partner = DSD_PARTNER_CONFIG.find((entry) => entry.companyId === hubspotId);
    const childIds = partner?.childCompanyIds ?? [];
    members = rowsOf(
      await sql.query(
        `SELECT a.id::text AS id, a.name, a.external_id FROM accounts a
          WHERE a.organization_id = $1 AND a.source = 'hubspot'
            AND (a.id = $2::uuid OR a.external_id = ANY($3::text[])
                 OR (lower(a.name) = lower($4) AND lower(COALESCE(a.customer_type, '')) LIKE '%distributor%'))`,
        [organizationId, id, childIds, str(base.name)],
      ),
    );
  }
  const accountIds = members.map((row) => str(row.id));
  const facts = rowsOf(
    await sql.query(
      `SELECT MAX(ship_date)::text AS last_order,
              COUNT(*) FILTER (WHERE ship_date >= (CURRENT_DATE - INTERVAL '12 months'))::int AS orders,
              COALESCE(SUM(revenue) FILTER (WHERE ship_date >= (CURRENT_DATE - INTERVAL '12 months')), 0)::float AS revenue
         FROM orders WHERE organization_id = $1 AND source = 'hubspot' AND account_id = ANY($2::uuid[])
          AND COALESCE(revenue, 0) > 0`,
      [organizationId, accountIds],
    ),
  )[0];
  return {
    type,
    id,
    name: str(base.name),
    hubspotId: str(base.external_id) || null,
    ownerName: str(base.owner) || null,
    companies: members
      .filter((row) => str(row.external_id))
      .map((row) => ({ hubspotId: str(row.external_id), name: str(row.name) })),
    facts: {
      lastOrder: str(facts?.last_order).slice(0, 10) || null,
      orders12m: Number(facts?.orders ?? 0),
      revenue12m: Math.round(Number(facts?.revenue ?? 0)),
    },
  };
}
