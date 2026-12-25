import { dataGeneration } from "@/lib/data-generation";
import { queryLocationRunRates } from "@/lib/run-rate-load";
import { cacheLife, cacheTag } from "next/cache";
import { NEW_CUSTOMER_EXCLUDED_INDUSTRIES } from "@/config/new-customers";
import { POD_TYPES, PRODUCT_PODS } from "@/config/sku-pods";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { RETAILER_CHANNEL_SQL, industrySql } from "@/lib/directory/sql";
import { podLineSql } from "@/lib/directory/sku-pods";
import { NC_CHANNELS, type Bought, type NcChannel, type NcLocation, type NcSnapshot, type Visit } from "@/lib/new-customers/model";
import { packJson, unpackJson } from "@/lib/packed-json";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { accountCityState } from "@/lib/sources/account-place";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

/** How far back a first order can be and still matter: the 90-day window and the 90 days before it, for the comparison. */
export const NC_LOOKBACK_DAYS = 180;

export type NcResult = { state: "no-database" } | { state: "error"; message: string } | { state: "ready"; data: NcSnapshot };

/** Locations with a first order, overall or in a channel, in the last 180 days, as of `today` (Pacific). Shared cache. */
export async function loadNewCustomerSnapshot(today: string): Promise<NcResult> {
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
  return packJson(await queryNewCustomers(sql, await leiloOrganizationId(sql), today));
}

/** The paid orders every page counts, at HubSpot locations that are not distributors by name, company ID or Industry Type. */
export function ncPaidOrdersSql() {
  const excluded = NEW_CUSTOMER_EXCLUDED_INDUSTRIES.map((value) => `'${value.toLowerCase().replace(/'/g, "''")}'`).join(", ");
  return `paid AS (
         SELECT a.id AS loc_id, o.id AS order_id, o.ship_date, o.revenue, ${RETAILER_CHANNEL_SQL} AS channel,
                COALESCE(NULLIF(btrim(o.dsd_partner_key), ''), NULLIF(btrim(o.partner), '')) AS partner
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
         WHERE o.organization_id = $1 AND a.organization_id = $1 AND a.source = 'hubspot'
           AND o.ship_date IS NOT NULL AND o.ship_date <= $2::date AND o.revenue > 0
           AND ${hubspotRetailerPaidSql("o")}
           ${excludeDistributorAccountSql("a")}
           AND lower(COALESCE(${industrySql("h", "a")}, '')) NOT IN (${excluded})
       )`;
}

export async function queryNewCustomers(sql: Sql, organizationId: string, today: string): Promise<NcSnapshot> {
  const rows = asRows(
    await sql.query(
      `WITH ${accountRootsCte()},
       ${hubspotIndustryCte()},
       ${ncPaidOrdersSql()},
       firsts AS (
         SELECT loc_id, channel, MIN(ship_date) AS first_day FROM paid GROUP BY 1, 2
       ),
       wanted AS (
         SELECT loc_id FROM firsts GROUP BY 1
         HAVING MAX(first_day) > $2::date - ${NC_LOOKBACK_DAYS}
       ),
       recent AS (
         SELECT p.* FROM paid p JOIN wanted w USING (loc_id) WHERE p.ship_date > $2::date - ${NC_LOOKBACK_DAYS}
       ),
       pl AS (${podLineSql({ orders: "recent", orgSlot: "$1", keep: ["loc_id", "ship_date", "channel"] })}),
       bought AS (
         SELECT loc_id, ship_date, channel,
                COUNT(DISTINCT flavor) FILTER (WHERE flavor IS NOT NULL AND pod_type IS DISTINCT FROM '${POD_TYPES.drinkMix}')::int AS can,
                COUNT(DISTINCT flavor) FILTER (WHERE flavor IS NOT NULL AND pod_type = '${POD_TYPES.drinkMix}')::int AS powder,
                (BOOL_OR(flavor IS NULL AND product_type = '${PRODUCT_PODS.extract}'))::int AS extract,
                (BOOL_OR(flavor IS NULL AND product_type = '${PRODUCT_PODS.flakes}'))::int AS flakes,
                (BOOL_OR(COALESCE(unreported_cans, false)))::int AS unreported
         FROM pl GROUP BY 1, 2, 3
       ),
       visits AS (
         SELECT p.loc_id, p.ship_date, p.channel, SUM(p.revenue) AS amount,
                (ARRAY_AGG(p.partner ORDER BY p.revenue DESC, p.order_id))[1] AS partner
         FROM paid p JOIN wanted w USING (loc_id) GROUP BY 1, 2, 3
       ),
       per_loc AS (
         SELECT v.loc_id,
                json_agg(json_build_array(v.ship_date::text, v.channel, v.amount, v.partner,
                         CASE WHEN v.ship_date > $2::date - ${NC_LOOKBACK_DAYS}
                              THEN json_build_array(COALESCE(b.can, 0), COALESCE(b.powder, 0), COALESCE(b.extract, 0), COALESCE(b.flakes, 0), COALESCE(b.unreported, 0))
                         END)
                         ORDER BY v.ship_date, v.channel) AS visits
         FROM visits v
         LEFT JOIN bought b ON b.loc_id = v.loc_id AND b.ship_date = v.ship_date AND b.channel = v.channel
         GROUP BY 1
       )
       SELECT l.loc_id, l.visits, a.name, a.address, a.region, NULLIF(a.state_code, '') AS state,
              NULLIF(btrim(a.owner_name), '') AS owner, ${industrySql("h", "a")} AS industry,
              r.id AS account_id, r.name AS account_name
       FROM per_loc l
       JOIN accounts a ON a.id = l.loc_id
       JOIN accounts r ON r.id = ${accountRootSql("a")}
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id`,
      [organizationId, today],
    ),
  );
  const [latest, accountFirsts, runRates] = await Promise.all([
    sql.query(
      `WITH ${hubspotIndustryCte()}, ${ncPaidOrdersSql()}
       SELECT channel, MAX(ship_date)::text AS day FROM paid GROUP BY 1`,
      [organizationId, today],
    ),
    // First order in each channel across all of an account's locations, for the badges on account pages.
    sql.query(
      `WITH ${accountRootsCte()}, ${hubspotIndustryCte()}, ${ncPaidOrdersSql()},
       by_root AS (
         SELECT ${accountRootSql("a")} AS root_id, p.channel, MIN(p.ship_date) AS first_day
         FROM paid p JOIN accounts a ON a.id = p.loc_id GROUP BY 1, 2
       )
       SELECT root_id::text AS root_id, json_agg(json_build_array(channel, first_day::text) ORDER BY first_day) AS firsts
       FROM by_root GROUP BY 1
       HAVING MAX(first_day) > $2::date - ${NC_LOOKBACK_DAYS}`,
      [organizationId, today],
    ),
    queryLocationRunRates(sql, organizationId, "nationwide", today),
  ]);
  const rates = new Map(runRates.map((rate) => [rate.locationId, { monthly: rate.monthly, tooEarly: rate.tooEarly }]));
  const locations: NcLocation[] = rows.map((row) => {
    const state = blank(row.state);
    const place = accountCityState(blank(row.address), blank(row.region) ?? state);
    return {
      id: str(row.loc_id),
      name: str(row.name) || "Unnamed location",
      city: place.city,
      state: state ?? place.state,
      accountId: str(row.account_id),
      accountName: str(row.account_name) || "Unnamed account",
      hasParent: str(row.account_id) !== str(row.loc_id),
      owner: blank(row.owner),
      industry: blank(row.industry),
      visits: (row.visits as unknown[][]).map(visitFrom),
      runRate: rates.get(str(row.loc_id)) ?? null,
    };
  });
  const loaded = new Map(asRows(latest).map((row) => [str(row.channel) as NcChannel, dateOnly(row.day)]));
  return {
    today,
    locations,
    accounts: asRows(accountFirsts).map((row) => ({
      id: str(row.root_id),
      firsts: (row.firsts as [string, string][]).map(([channel, date]) => ({ channel: channel as NcChannel, date: dateOnly(date)! })),
    })),
    loadedThrough: NC_CHANNELS.flatMap((channel) => {
      const date = loaded.get(channel);
      return date ? [{ channel, date }] : [];
    }),
  };
}

function visitFrom(value: unknown[]): Visit {
  const [date, channel, amount, partner, bought] = value as [string, string, number, string | null, number[] | null];
  return {
    date: dateOnly(date)!,
    channel: channel as NcChannel,
    amount: num(amount),
    partner: channel === "DSD" ? blank(partner) : null,
    bought: bought ? ({ can: bought[0], powder: bought[1], extract: bought[2], flakes: bought[3], unreported: bought[4] ?? 0 } satisfies Bought) : null,
  };
}
