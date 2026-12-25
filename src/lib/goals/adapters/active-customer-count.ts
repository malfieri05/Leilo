import { distributorIndustrySql } from "@/config/distributor-industries";
import { SNAPSHOT_MAX_AGE_DAYS } from "@/config/goals";
import { activeCustomerCounts } from "@/lib/customer-count";
import type { Sql } from "@/lib/db";
import { asRows, num, str } from "@/lib/directory/db-access";
import { industrySql } from "@/lib/directory/sql";
import type { Territory } from "@/lib/goals/model";
import { territorySql } from "@/lib/goals/territory";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { companyStateSql } from "@/lib/sources/landed-state";
import { addDays } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

/**
 * Customer LOCATIONS by territory for the Goals page.
 *
 * Today: the shared `activeCustomerCount()` (customer-count.ts), the same count as the Retailer Map and Find Us: stores
 * whose HubSpot Type is Key, Mature, New or At Risk, self-distribution stores with their parent's Type when blank,
 * distributors and chain parents that do not order left out, and so are companies with a distributor or sub-distributor
 * Industry Type (`distributor-industries.ts`). The goals' "nationwide" is every state outside the
 * Southeast and California, so the three add up to the whole country.
 *
 * HubSpot keeps no history of Type, so an earlier day uses the count saved then (`goal_snapshots`, up to two weeks
 * older; the Dec 31 count that 2027 is measured from is saved by the post-sync warm-up). With none saved, it is worked
 * out from paid orders by ARK's own type rules, with the same Industry Type rule.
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
  if (asOf >= today) return { counts: await fromType(today), source: "hubspot" };
  const saved = await fromSnapshot(sql, organizationId, asOf);
  if (saved) return { ...saved, source: "saved" };
  return { counts: await fromOrders(sql, organizationId, asOf), source: "orders" };
}

function counts(rows: Record<string, unknown>[]): CustomerCounts {
  const by = new Map(rows.map((row) => [str(row.territory), num(row.count)]));
  const result = { nationwide: by.get("nationwide") ?? 0, southeast: by.get("southeast") ?? 0, california: by.get("california") ?? 0 };
  return { ...result, all: result.nationwide + result.southeast + result.california };
}

async function fromType(today: string): Promise<CustomerCounts> {
  const counts = await activeCustomerCounts({ asOf: today });
  if (!counts) throw new Error("The database is not connected.");
  const { nationwide: all, southeast, california } = counts;
  return {
    all: all.locations,
    southeast: southeast.locations,
    california: california.locations,
    nationwide: all.locations - southeast.locations - california.locations,
  };
}

async function fromSnapshot(sql: Sql, organizationId: string, asOf: string) {
  const rows = asRows(
    await sql.query(
      `SELECT replace(metric, 'customers:', '') AS territory, value AS count, day::text AS day FROM goal_snapshots
       WHERE organization_id = $1 AND metric LIKE 'customers:%' AND day = (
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
        `WITH ${hubspotIndustryCte()},
         loc AS (
           SELECT a.id, ${companyStateSql("a")} AS state, COUNT(*)::int AS orders, MAX(o.ship_date) AS last_order
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
           WHERE o.organization_id = $1 AND o.ship_date <= $2::date AND ${hubspotRetailerPaidSql("o")} ${excludeDistributorAccountSql("a")}
             AND NOT ${distributorIndustrySql(industrySql("h", "a"))}
           GROUP BY 1, 2
         )
         SELECT ${territorySql("state")} AS territory, COUNT(*)::int AS count
         FROM loc WHERE ${trackedTypeCase("orders", "last_order", "$2")} IS NOT NULL GROUP BY 1`,
        [organizationId, asOf],
      ),
    ),
  );
}

/**
 * Saves the day's count so an earlier day can still be read later. A later save the same day replaces it, so each day
 * keeps its last count. Nothing saves under a day once it is over, so the Dec 31 count the next year is measured from
 * is fixed from Jan 1 on. Called after the Goals page is sent and by the post-sync warm-up on Dec 31 (Chicago time).
 */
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
