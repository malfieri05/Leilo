import { dataGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { RETAILER_CHANNEL_SQL, industrySql } from "@/lib/directory/sql";
import { packJson, unpackJson } from "@/lib/packed-json";
import { queryLocationRunRates } from "@/lib/run-rate-load";
import { REORDER_CHANNELS, reorderScore, type ReorderChannel, type ReorderRow, type ReorderSnapshot } from "@/lib/reorder/model";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

export type ReorderResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: ReorderSnapshot };

/** Every scored location nationwide, as of `today` (Pacific). Kept in the shared cache with the sales pages. */
export async function loadReorderSnapshot(today: string): Promise<ReorderResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return { state: "ready", data: unpackJson(await cachedSnapshot(today)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedSnapshot(today: string) {
  return dataGeneration().then((generation) => cachedSnapshotFor(generation, today));
}

async function cachedSnapshotFor(generation: number, today: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return packJson(await queryReorder(sql, await leiloOrganizationId(sql), today));
}

/** `runRates: false` skips the run rates (Revenue at risk), for callers that only count overdue locations. */
export async function queryReorder(
  sql: Sql,
  organizationId: string,
  today: string,
  options: { runRates?: boolean } = {},
): Promise<ReorderSnapshot> {
  const [result, runRates] = await Promise.all([
    sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()},
       paid AS (
         SELECT a.id AS loc_id, o.id AS order_id, o.ship_date, o.revenue, ${RETAILER_CHANNEL_SQL} AS channel,
                COALESCE(NULLIF(btrim(o.dsd_partner_key), ''), NULLIF(btrim(o.partner), '')) AS partner
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1 AND a.organization_id = $1 AND a.source = 'hubspot'
           AND o.ship_date IS NOT NULL AND o.ship_date <= $2::date AND o.revenue > 0
           AND ${hubspotRetailerPaidSql("o")}
           ${excludeDistributorAccountSql("a")}
       ),
       days AS (
         SELECT loc_id, ship_date, SUM(revenue) AS amount,
                (ARRAY_AGG(channel ORDER BY revenue DESC, order_id))[1] AS channel,
                (ARRAY_AGG(partner ORDER BY revenue DESC, order_id))[1] AS partner
         FROM paid GROUP BY 1, 2
       ),
       loc AS (
         SELECT loc_id, ARRAY_AGG(ship_date::text ORDER BY ship_date) AS days, AVG(amount) AS average_order,
                (ARRAY_AGG(amount ORDER BY ship_date DESC))[1] AS last_amount,
                (ARRAY_AGG(channel ORDER BY ship_date DESC))[1] AS channel,
                (ARRAY_AGG(partner ORDER BY ship_date DESC))[1] AS partner
         FROM days GROUP BY 1
       )
       SELECT l.*, a.name, NULLIF(a.state_code, '') AS state, NULLIF(btrim(a.owner_name), '') AS owner,
              ${industrySql("h", "a")} AS industry, r.id AS account_id, r.name AS account_name
       FROM loc l
       JOIN accounts a ON a.id = l.loc_id
       JOIN accounts r ON r.id = ${accountRootSql("a")}
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id`,
      [organizationId, today],
    ),
    options.runRates === false ? [] : queryLocationRunRates(sql, organizationId, "nationwide", today),
  ]);
  const rows = asRows(result);
  const rates = new Map(runRates.map((rate) => [rate.locationId, rate]));
  const latest = new Map<ReorderChannel, string>();
  const scored: ReorderRow[] = [];
  for (const row of rows) {
    const channel = str(row.channel) as ReorderChannel;
    const orderDays = (row.days as unknown[]).map((day) => dateOnly(day)!);
    const lastOrder = orderDays[orderDays.length - 1];
    if (lastOrder > (latest.get(channel) ?? "")) latest.set(channel, lastOrder);
    const score = reorderScore(orderDays, today);
    if (!score) continue;
    scored.push({
      id: str(row.loc_id),
      name: str(row.name) || "Unnamed location",
      state: blank(row.state),
      accountId: str(row.account_id),
      accountName: str(row.account_name) || "Unnamed account",
      hasParent: str(row.account_id) !== str(row.loc_id),
      channel,
      partner: channel === "DSD" ? blank(row.partner) : null,
      owner: blank(row.owner),
      industry: blank(row.industry),
      orders: orderDays.length,
      ...score,
      lastOrder,
      lastAmount: num(row.last_amount),
      averageOrder: num(row.average_order),
      revenueAtRisk: rates.get(str(row.loc_id))?.monthly ?? null,
      runRateTooEarly: rates.get(str(row.loc_id))?.tooEarly ?? false,
    });
  }
  return {
    today,
    rows: scored,
    unscored: rows.length - scored.length,
    loadedThrough: REORDER_CHANNELS.flatMap((channel) => {
      const date = latest.get(channel);
      return date ? [{ channel, date }] : [];
    }),
  };
}
