import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { accountEnrichmentStats, hubspotCompanyUrl } from "@/lib/sources/accounts";
import { distributorToThroughRows, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import {
  lookupAccountStatus,
  loadAccountStatusLookup,
  retailerRevenueOrderSql,
  type AccountStatusLookup,
} from "@/lib/sources/account-status";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import {
  defaultRetentionYear,
  isWinBack,
  reorderCurveRows,
  retentionChannel,
  retentionYearOptions,
  winBackBreakout,
  type ReorderAccount,
  type ReorderRow,
  type RetentionBreakout,
  type RetentionChannel,
  type WinBackAccount,
} from "@/lib/sources/cohort-retention";
import { HUBSPOT_ORDER_SOURCE, hubspotOverviewChannelSql, hubspotOverviewToSql } from "@/lib/sources/hubspot-sales-segment";
import { loadSalesTrends } from "@/lib/sources/sales-overview-trends";
import type { SalesTrends } from "@/lib/sources/trend-buckets";
import {
  addDays,
  cityFromAccountAddress,
  type ProductFamily,
  type ResolvedPeriod,
  type SalesQuery,
  type TierAccount,
} from "@/lib/sources/sales-overview-model";

import {
  buildMethods,
  foldLines,
  mergeIndustry,
  unclassifiedInPeriod,
  unclassifiedRevenueInPeriod,
  accountName,
} from "@/lib/sources/sales-overview-shape";


/** Kehe and UNFI ship to a warehouse. That account is not a retailer door. */
const NOT_DISTRIBUTOR_ACCOUNT = `AND a.name !~* '\\m(kehe|unfi)\\M'`;
const NAME_LIMIT = 200;

export type MethodStatus = "ready" | "none-landed" | "none-in-period" | "none-in-view" | "not-in-region";

export type MethodCard = {
  label: "Direct" | "DSD" | "KEHE" | "UNFI";
  revenue: number;
  orders: number;
  priorRevenue: number | null;
  share: number | null;
  status: MethodStatus;
};

export type AccountName = { id: string; name: string; accountStatus?: string | null };

export type WinBackRetailer = {
  id: string;
  name: string;
  hubspotUrl: string | null;
  industryType: string;
  channel: RetentionChannel;
  owner: string | null;
  orders: number;
  lastOrder: string;
  lifetimeRevenue: number;
};

export type RetentionSections = {
  winBackCount: number;
  buyerCount: number;
  breakout: RetentionBreakout[];
  retailers: WinBackRetailer[];
  reorderYears: { year: number; rows: ReorderRow[] }[];
  defaultYear: number;
};

export type SalesOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      total: number;
      priorTotal: number | null;
      methods: MethodCard[];
      distributorNote: string | null;
      unclassifiedOrders: number;
      unclassifiedRevenue: number;
      skus: { sku: string; revenue: number }[];
      families: { family: ProductFamily; revenue: number }[];
      lineRevenue: number;
      health: {
        lifetime: number;
        types: { type: string; count: number }[];
      };
      retention: RetentionSections;
      trends: SalesTrends;
      cohort: { total: number; names: AccountName[] } | null;
      tierAccounts: TierAccount[];
      industry: IndustryRow[];
      enrichment: {
        shopifyAccounts: number;
        hubspotMatched: number;
        withIndustry: number;
        needsType: number;
      } | null;
      distributorFlows: DistributorFlowRow[];
    };

export type IndustryRow = {
  type: string;
  accounts: number;
  revenue: number;
  share: number;
  blankNames: AccountName[];
  blankTotal: number;
};

type SqlRow = Record<string, unknown>;

export async function loadSalesOverview(
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
): Promise<SalesOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    const [
      methodRows,
      everRows,
      skuRows,
      healthRows,
      retention,
      tierRows,
      industryAccounts,
      industryRevenue,
      blank,
      enrichment,
      distributorFlows,
      statusLookup,
      trends,
    ] = await Promise.all([
        methodTotals(sql, organizationId, query, period),
        everLanded(sql, organizationId),
        skuTotals(sql, organizationId, query, period),
      healthTotals(sql, organizationId, query),
      loadRetentionSections(sql, organizationId, query, today),
        tierAccounts(sql, organizationId, query, period, today),
        industryAccountCounts(sql, organizationId, query),
        industryRevenueTotals(sql, organizationId, query, period),
        blankIndustry(sql, organizationId, query),
        accountEnrichmentStats(sql, organizationId),
        distributorToThroughRows(sql, organizationId, query.region, period),
        loadAccountStatusLookup(organizationId),
        loadSalesTrends(sql, organizationId, query, period, today),
      ]);

    const cohort = query.cohort ? await cohortNames(sql, organizationId, query, healthRows) : null;
    const cohortWithStatus = cohort
      ? {
          total: cohort.total,
          names: cohort.names.map((account) => ({
            ...account,
            accountStatus: lookupAccountStatus(statusLookup, account),
          })),
        }
      : null;

    const methods = buildMethods(methodRows, everRows, query, period);
    const total = methods.reduce((sum, method) => sum + method.revenue, 0);
    const priorTotal = period.compareFrom ? methods.reduce((sum, method) => sum + (method.priorRevenue ?? 0), 0) : null;
    for (const method of methods) method.share = total > 0 ? method.revenue / total : null;

    const folded = foldLines(skuRows);

    return {
      state: "ready",
      total,
      priorTotal,
      methods,
      distributorNote:
        query.region === "nationwide" ? null : "Distributor invoices are not split by retailer state yet.",
      unclassifiedOrders: query.region === "nationwide" ? unclassifiedInPeriod(methodRows, period) : 0,
      unclassifiedRevenue: query.region === "nationwide" ? unclassifiedRevenueInPeriod(methodRows, period) : 0,
      skus: folded.skus,
      families: folded.families,
      lineRevenue: folded.lineRevenue,
      health: healthRows,
      retention,
      trends,
      cohort: cohortWithStatus,
      tierAccounts: tierRows.map((account) => ({
        id: account.id,
        name: account.name,
        revenue: account.revenue,
        revenue12m: account.revenue12m,
        revenue90d: account.revenue90d,
        skuCount90: account.skuCount90,
        city: account.city,
        state: account.state,
        industryType: account.industryType,
        customerType: account.customerType,
        accountStatus: lookupAccountStatus(statusLookup, account),
      })),
      industry: mergeIndustry(industryAccounts, industryRevenue, blank, statusLookup),
      enrichment: enrichment.state === "ready" ? enrichment : null,
      distributorFlows,
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function methodTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId, HUBSPOT_ORDER_SOURCE];
  const region = revenueRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const prior = between("o.ship_date", period.compareFrom, period.compareTo, params);
  return rows(
    await sql.query(
      `SELECT
         o.ordering_method,
         o.direction,
         o.exclude_from_direct,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COUNT(*) FILTER (WHERE ${current})::int AS orders,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_revenue,
         COUNT(*)::int AS in_view
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.source = $2
         AND o.revenue > 0
         AND (
           (o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false)
           OR (o.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND o.direction = 'to')
           OR o.ordering_method = 'Unclassified'
         )
         ${region}
       GROUP BY o.ordering_method, o.direction, o.exclude_from_direct`,
      params,
    ),
  );
}

async function everLanded(sql: Sql, organizationId: string) {
  return rows(
    await sql.query(
      `SELECT ordering_method, COUNT(*)::int AS orders
       FROM orders
       WHERE organization_id = $1
         AND source = $2
         AND revenue > 0
         AND (
           (ordering_method = 'Direct' AND direction = 'direct' AND exclude_from_direct = false)
           OR (ordering_method IN ('KEHE', 'UNFI', 'DSD') AND direction = 'to')
         )
       GROUP BY ordering_method`,
      [organizationId, HUBSPOT_ORDER_SOURCE],
    ),
  );
}

async function skuTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const region = revenueRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  return rows(
    await sql.query(
      `SELECT
         COALESCE(NULLIF(btrim(l.sku), ''), '') AS sku,
         COALESCE(l.product_type, '') AS title,
         SUM(l.revenue) AS revenue
       FROM order_lines l
       JOIN orders o ON o.id = l.order_id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND ${hubspotOverviewToSql("o")}
         AND ${current}
         AND l.revenue > 0
         ${region}
       GROUP BY 1, 2`,
      params,
    ),
  );
}

async function healthTotals(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT a.id,
                COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type
         FROM accounts a
         JOIN orders o ON o.account_id = a.id
         ${hubspotIndustryJoin()}
         WHERE a.organization_id = $1
           AND o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${retailerRevenueOrderSql()}
           ${region}
           ${excludeDistributorAccountSql("a.name")}
         GROUP BY a.id, 2
       )
       SELECT customer_type, COUNT(*)::int AS count
       FROM rolled
       GROUP BY 1
       ORDER BY count DESC, customer_type`,
      params,
    ),
  );
  const types = result.map((row) => ({
    type: text(row.customer_type) || "No type",
    count: num(row.count),
  }));
  return {
    lifetime: types.reduce((sum, row) => sum + row.count, 0),
    types,
  };
}

type TierSource = TierAccount & { industryType: string | null; customerType: string | null };

async function tierAccounts(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const yearStart = bind(params, addDays(today, -365));
  const yearEnd = bind(params, today);
  const day90 = bind(params, addDays(today, -90));
  const rolling12 = `o.ship_date >= ${yearStart}::date AND o.ship_date <= ${yearEnd}::date`;
  const rolling90 = `o.ship_date >= ${day90}::date AND o.ship_date <= ${yearEnd}::date`;
  const directOrder = `${hubspotOverviewChannelSql("direct")} AND o.ship_date IS NOT NULL`;
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       sku_90 AS (
         SELECT o.account_id,
                COUNT(DISTINCT NULLIF(btrim(l.sku), ''))::int AS sku_count
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1
           AND ${directOrder}
           AND ${rolling90}
           AND l.revenue > 0
           ${region}
           ${NOT_DISTRIBUTOR_ACCOUNT}
         GROUP BY o.account_id
       )
       SELECT
         a.id::text AS id,
         a.name,
         NULLIF(btrim(a.address), '') AS address,
         NULLIF(btrim(a.region), '') AS state,
         NULLIF(btrim(${resolvedIndustrySql()}), '') AS industry_type,
         NULLIF(btrim(${resolvedCustomerSql()}), '') AS customer_type,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling12}), 0) AS revenue_12m,
         COALESCE(SUM(o.revenue) FILTER (WHERE ${rolling90}), 0) AS revenue_90,
         COALESCE(MAX(sk.sku_count), 0)::int AS sku_count_90
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       LEFT JOIN sku_90 sk ON sk.account_id = a.id
       WHERE o.organization_id = $1
         AND ${directOrder}
         ${region}
         ${NOT_DISTRIBUTOR_ACCOUNT}
       GROUP BY a.id, a.name, a.address, a.region, 5, 6
       HAVING COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) > 0`,
      params,
    ),
  );
  return result.map((row) => {
    const address = blank(row.address);
    return {
      id: text(row.id),
      name: text(row.name),
      revenue: num(row.revenue),
      revenue12m: num(row.revenue_12m),
      revenue90d: num(row.revenue_90),
      skuCount90: num(row.sku_count_90),
      city: cityFromAccountAddress(address),
      state: blank(row.state),
      industryType: blank(row.industry_type),
      customerType: blank(row.customer_type),
    };
  });
}

async function industryAccountCounts(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry, COUNT(*)::int AS accounts
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         ${region}
         ${excludeDistributorAccountSql("a.name")}
       GROUP BY 1`,
      params,
    ),
  );
}

async function industryRevenueTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId];
  const region = revenueRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry, SUM(o.revenue) AS revenue
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotIndustryJoin()}
       WHERE o.organization_id = $1
         AND ${hubspotOverviewToSql("o")}
         AND ${current}
         ${region}
       GROUP BY 1`,
      params,
    ),
  );
}

async function blankIndustry(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  const needsType = `NULLIF(btrim(${resolvedIndustrySql()}), '') IS NULL`;
  const [countRows, nameRows] = await Promise.all([
    sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COUNT(*)::int AS count
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND ${needsType}
         ${region}`,
      params,
    ),
    sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND ${needsType}
         ${region}
       ORDER BY a.name
       LIMIT ${NAME_LIMIT}`,
      params,
    ),
  ]);
  return {
    total: num(rows(countRows)[0]?.count),
    names: rows(nameRows).map(accountName),
  };
}

async function cohortNames(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  health: { lifetime: number },
) {
  if (query.cohort !== "lifetime") return null;
  const built = rolled(organizationId, query);
  const result = rows(
    await sql.query(
      `${built.sql}
       SELECT id, name
       FROM rolled
       ORDER BY name
       LIMIT ${NAME_LIMIT}`,
      built.params,
    ),
  );
  return { total: health.lifetime, names: result.map(accountName) };
}

function rolled(organizationId: string, query: SalesQuery) {
  const params: unknown[] = [];
  const org = bind(params, organizationId);
  const paid = retailerRevenueOrderSql();
  const region = accountRegion(query.region, params);
  const sql = `WITH rolled AS (
    SELECT a.id::text AS id, a.name
    FROM accounts a
    JOIN orders o ON o.account_id = a.id
    WHERE a.organization_id = ${org}
      AND o.organization_id = ${org}
      AND o.ship_date IS NOT NULL
      AND ${paid}
      ${region}
      ${excludeDistributorAccountSql("a.name")}
    GROUP BY a.id, a.name
  )`;
  return { sql, params };
}

const RETAILER_PAID = `o.source = 'hubspot'
  AND o.ship_date IS NOT NULL
  AND COALESCE(o.revenue, 0) > 0
  AND (
    (o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false)
    OR (o.ordering_method IN ('KEHE', 'DSD') AND o.direction = 'through')
  )`;

const RETAILER_CHANNEL = `CASE
  WHEN o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false THEN 'Direct'
  WHEN o.ordering_method = 'KEHE' AND o.direction = 'through' THEN 'KEHE'
  ELSE 'DSD'
END`;

async function loadRetentionSections(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  today: string,
): Promise<RetentionSections> {
  const [winBackRows, reorderRows] = await Promise.all([
    loadWinBackAccounts(sql, organizationId, query),
    loadReorderAccounts(sql, organizationId, query, today),
  ]);
  const accounts: WinBackAccount[] = [];
  const retailers: WinBackRetailer[] = [];
  for (const row of winBackRows) {
    const channel = retentionChannel(text(row.channel));
    const lastOrder = text(row.last_order).slice(0, 10);
    const lifetimeOrders = num(row.lifetime_orders);
    if (!channel || !lastOrder) continue;
    const industry = text(row.industry) || "Needs a type";
    accounts.push({ industry, channel, lifetimeOrders, lastOrder });
    if (!isWinBack(lifetimeOrders, lastOrder, today)) continue;
    retailers.push({
      id: text(row.id),
      name: text(row.name),
      hubspotUrl: hubspotCompanyUrl(blank(row.hubspot_id)),
      industryType: industry,
      channel,
      owner: blank(row.owner_name),
      orders: lifetimeOrders,
      lastOrder,
      lifetimeRevenue: num(row.lifetime_revenue),
    });
  }
  retailers.sort((left, right) => right.lifetimeRevenue - left.lifetimeRevenue || left.name.localeCompare(right.name));
  const summary = winBackBreakout(accounts, today);
  const years = retentionYearOptions(today);
  const grouped = new Map<number, ReorderAccount[]>(years.map((year) => [year, []]));
  for (const row of reorderRows) {
    const channel = retentionChannel(text(row.channel));
    const firstOrder = text(row.first_order).slice(0, 10);
    if (!channel || !firstOrder) continue;
    const year = Number(firstOrder.slice(0, 4));
    grouped.get(year)?.push({
      industry: text(row.industry) || "Needs a type",
      channel,
      firstOrder,
      secondOrder: text(row.second_order).slice(0, 10) || null,
    });
  }
  return {
    winBackCount: summary.winBack,
    buyerCount: summary.buyers,
    breakout: summary.rows,
    retailers,
    reorderYears: years.map((year) => ({
      year,
      rows: reorderCurveRows(grouped.get(year) ?? [], today),
    })),
    defaultYear: defaultRetentionYear(today),
  };
}

async function loadWinBackAccounts(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       paid AS (
         SELECT
           a.id,
           a.name,
           CASE WHEN a.source = 'hubspot' THEN a.external_id ELSE h.hubspot_external_id END AS hubspot_id,
           COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
           NULLIF(btrim(a.owner_name), '') AS owner_name,
           o.ship_date,
           o.revenue,
           ${RETAILER_CHANNEL} AS channel
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND ${RETAILER_PAID}
           ${region}
           ${excludeDistributorAccountSql("a.name")}
       ),
       latest AS (
         SELECT DISTINCT ON (id) id, channel
         FROM paid
         ORDER BY id, ship_date DESC, revenue DESC, channel
       )
       SELECT
         p.id::text AS id,
         p.name,
         MAX(p.hubspot_id) AS hubspot_id,
         MAX(p.industry) AS industry,
         MAX(p.owner_name) AS owner_name,
         COUNT(*)::int AS lifetime_orders,
         MAX(p.ship_date)::text AS last_order,
         SUM(p.revenue) AS lifetime_revenue,
         l.channel
       FROM paid p
       JOIN latest l ON l.id = p.id
       GROUP BY p.id, p.name, l.channel`,
      params,
    ),
  );
}

async function loadReorderAccounts(sql: Sql, organizationId: string, query: SalesQuery, today: string) {
  const params: unknown[] = [organizationId];
  const region = accountRegion(query.region, params);
  const [fromYear] = retentionYearOptions(today);
  const from = bind(params, `${fromYear}-01-01`);
  const to = bind(params, `${Number(today.slice(0, 4))}-12-31`);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       paid AS (
         SELECT
           a.id,
           COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), 'Needs a type') AS industry,
           o.ship_date,
           o.revenue,
           ${RETAILER_CHANNEL} AS channel
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND a.organization_id = $1
           AND ${RETAILER_PAID}
           ${region}
           ${excludeDistributorAccountSql("a.name")}
       ),
       ranked AS (
         SELECT
           id,
           industry,
           ship_date,
           channel,
           ROW_NUMBER() OVER (PARTITION BY id ORDER BY ship_date, revenue DESC, channel) AS n
         FROM paid
       )
       SELECT
         MAX(industry) AS industry,
         (MIN(ship_date) FILTER (WHERE n = 1))::text AS first_order,
         (MIN(ship_date) FILTER (WHERE n = 2))::text AS second_order,
         MIN(channel) FILTER (WHERE n = 1) AS channel
       FROM ranked
       GROUP BY id
       HAVING (MIN(ship_date) FILTER (WHERE n = 1)) >= ${from}::date
          AND (MIN(ship_date) FILTER (WHERE n = 1)) <= ${to}::date`,
      params,
    ),
  );
}

function revenueRegion(region: SalesQuery["region"], params: unknown[]) {
  const states = stateSlots(region, params);
  if (!states) return "";
  return `AND o.ordering_method = 'Direct'
    AND o.direction = 'direct'
    AND o.exclude_from_direct = false
    AND upper(btrim(a.region)) IN (${states})
    ${NOT_DISTRIBUTOR_ACCOUNT}`;
}

function accountRegion(region: SalesQuery["region"], params: unknown[]) {
  const states = stateSlots(region, params);
  if (!states) return "";
  return `AND upper(btrim(a.region)) IN (${states})`;
}

function stateSlots(region: SalesQuery["region"], params: unknown[]) {
  if (region === "nationwide") return "";
  const states = region === "california" ? ["CA"] : ["FL", "GA", "SC", "NC", "MS", "TN", "AL"];
  return states
    .map((state) => {
      params.push(state);
      return `$${params.length}`;
    })
    .join(", ");
}

function between(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `${column} >= $${params.length - 1}::date AND ${column} <= $${params.length}::date`;
}

function bind(params: unknown[], value: unknown) {
  params.push(value);
  return `$${params.length}`;
}

function rows(value: unknown) {
  return Array.isArray(value) ? (value as SqlRow[]) : [];
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  return String(value);
}

function blank(value: unknown) {
  const trimmed = text(value).trim();
  return trimmed || null;
}
