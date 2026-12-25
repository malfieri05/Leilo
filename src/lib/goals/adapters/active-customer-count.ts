import { SNAPSHOT_MAX_AGE_DAYS } from "@/config/goals";
import type { Sql } from "@/lib/db";
import { asRows, num, str } from "@/lib/directory/db-access";
import type { Territory } from "@/lib/goals/model";
import { territorySql } from "@/lib/goals/territory";
import { TRACKED_CUSTOMER_TYPES } from "@/lib/sources/account-status";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { companyStateSql } from "@/lib/sources/landed-state";
import { addDays } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

/**
 * Customer LOCATIONS by territory for the Goals page.
 *
 * ADAPTER: agent 1's shared `activeCustomerCount()` replaces the body of this function when the branches merge. Keep
 * the name, the input and the four counts returned; nothing else on the Goals page needs to change.
 *
 * Today's logic: companies whose HubSpot Type is Key, Mature, New or At Risk now. HubSpot keeps no history of Type, so
 * an earlier day uses the count the Goals page saved then (`goal_snapshots`, up to two weeks older). With none saved,
 * it is worked out from paid orders by ARK's own type rules, which runs about 2% lower than HubSpot.
 */
export type CustomerCounts = Record<Territory | "all", number>;
export type CustomerCountSource = "hubspot" | "saved" | "orders";

export async function goalActiveCustomerCount(input: {
  sql: Sql;
  organizationId: string;
  asOf: string;
  /** The real day today: HubSpot Type is only right for this one. */
  today: string;
}): Promise<{ counts: CustomerCounts; source: CustomerCountSource; savedOn?: string }> {
  const { sql, organizationId, asOf, today } = input;
  if (asOf >= today) return { counts: await fromType(sql, organizationId), source: "hubspot" };
  const saved = await fromSnapshot(sql, organizationId, asOf);
  if (saved) return { ...saved, source: "saved" };
  return { counts: await fromOrders(sql, organizationId, asOf), source: "orders" };
}

function counts(rows: Record<string, unknown>[]): CustomerCounts {
  const by = new Map(rows.map((row) => [str(row.territory), num(row.count)]));
  const result = { nationwide: by.get("nationwide") ?? 0, southeast: by.get("southeast") ?? 0, california: by.get("california") ?? 0 };
  return { ...result, all: result.nationwide + result.southeast + result.california };
}

async function fromType(sql: Sql, organizationId: string) {
  // "CUSTOMER" is how HubSpot stores Mature Customer.
  const types = [...TRACKED_CUSTOMER_TYPES, "CUSTOMER"].map((type) => type.toLowerCase());
  return counts(
    asRows(
      await sql.query(
        `SELECT ${territorySql(companyStateSql("a"))} AS territory, COUNT(*)::int AS count
         FROM accounts a
         WHERE a.organization_id = $1 AND a.source = 'hubspot' AND lower(btrim(a.customer_type)) = ANY($2::text[])
         GROUP BY 1`,
        [organizationId, types],
      ),
    ),
  );
}

async function fromSnapshot(sql: Sql, organizationId: string, asOf: string) {
  const rows = asRows(
    await sql.query(
      `SELECT replace(metric, 'customers:', '') AS territory, value AS count, day::text AS day FROM goal_snapshots
       WHERE organization_id = $1 AND day = (
         SELECT MAX(day) FROM goal_snapshots
         WHERE organization_id = $1 AND metric LIKE 'customers:%' AND day BETWEEN $2::date AND $3::date
       )`,
      [organizationId, addDays(asOf, -SNAPSHOT_MAX_AGE_DAYS), asOf],
    ),
  );
  return rows.length === 3 ? { counts: counts(rows), savedOn: str(rows[0].day) } : null;
}

async function fromOrders(sql: Sql, organizationId: string, asOf: string) {
  return counts(
    asRows(
      await sql.query(
        `WITH loc AS (
           SELECT a.id, ${companyStateSql("a")} AS state, COUNT(*)::int AS orders, MAX(o.ship_date) AS last_order
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           WHERE o.organization_id = $1 AND o.ship_date <= $2::date AND ${hubspotRetailerPaidSql("o")} ${excludeDistributorAccountSql("a")}
           GROUP BY 1, 2
         )
         SELECT ${territorySql("state")} AS territory, COUNT(*)::int AS count
         FROM loc WHERE ${trackedTypeCase("orders", "last_order", "$2")} IS NOT NULL GROUP BY 1`,
        [organizationId, asOf],
      ),
    ),
  );
}

/** Saves today's count, once a day at most, so Dec 31 can still be read in 2027. Called after the page is sent. */
export async function saveCustomerSnapshot(sql: Sql, organizationId: string, day: string, values: CustomerCounts) {
  await sql`
    INSERT INTO goal_snapshots (organization_id, metric, day, value)
    SELECT ${organizationId}, v.metric, ${day}::date, v.value
    FROM (VALUES ('customers:nationwide', ${values.nationwide}::numeric), ('customers:southeast', ${values.southeast}::numeric),
                 ('customers:california', ${values.california}::numeric)) AS v(metric, value)
    ON CONFLICT (organization_id, metric, day) DO UPDATE SET value = EXCLUDED.value, saved_at = now()
    WHERE goal_snapshots.value <> EXCLUDED.value
  `;
}
