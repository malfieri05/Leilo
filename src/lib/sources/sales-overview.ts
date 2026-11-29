import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { accountEnrichmentStats } from "@/lib/sources/accounts";
import { distributorToThroughRows, type DistributorFlowRow } from "@/lib/sources/sales-to-through";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import {
  lookupAccountStatus,
  loadAccountStatusLookup,
  retailerRevenueOrderSql,
  type AccountStatusId,
  type AccountStatusLookup,
} from "@/lib/sources/account-status";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { loadFirstBuyCohorts, type FirstBuyCohorts } from "@/lib/sources/cohort-retention";
import { REVENUE_ORDER_SOURCE } from "@/lib/sources/revenue";
import { loadSalesTrends } from "@/lib/sources/sales-overview-trends";
import type { SalesTrends } from "@/lib/sources/trend-buckets";
import {
  addDays,
  assignTiers,
  BLANK_SEGMENT,
  cityFromAccountAddress,
  productFamilies,
  productFamily,
  segmentLabel,
  type CohortId,
  type ProductFamily,
  type ResolvedPeriod,
  type SalesQuery,
  type TierAccount,
  type TierBand,
} from "@/lib/sources/sales-overview-model";

const SAMPLE_TAG_REGEX = "(^|,\\s*)sample(\\s*,|$)";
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

export type AccountName = { id: string; name: string; accountStatus?: AccountStatusId | null };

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
        active: number;
        atRisk: number;
        past: number;
        prospects: number;
      };
      retention: {
        ordered: number;
        periodBuyers: number;
        oneTwo: number;
        threePlus: number;
        reorderedAfter: number;
        allTime: boolean;
      };
      firstBuy: FirstBuyCohorts;
      trends: SalesTrends;
      cohort: { total: number; names: AccountName[] } | null;
      tiers: TierBand[];
      segmentOptions: string[];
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
      prospectCount,
      retentionRows,
      tierRows,
      industryAccounts,
      industryRevenue,
      blank,
      enrichment,
      distributorFlows,
      statusLookup,
      firstBuy,
      trends,
    ] = await Promise.all([
        methodTotals(sql, organizationId, query, period),
        everLanded(sql, organizationId),
        skuTotals(sql, organizationId, query, period),
      healthTotals(sql, organizationId, query, today),
      prospectTotal(sql, organizationId, query),
      retentionTotals(sql, organizationId, query, period),
        tierAccounts(sql, organizationId, query, period, today),
        industryAccountCounts(sql, organizationId, query),
        industryRevenueTotals(sql, organizationId, query, period),
        blankIndustry(sql, organizationId, query),
        accountEnrichmentStats(sql, organizationId),
        distributorToThroughRows(sql, organizationId, query.region, period),
        loadAccountStatusLookup(organizationId, today),
        loadFirstBuyCohorts(sql, organizationId, query, today),
        loadSalesTrends(sql, organizationId, query, period, today),
      ]);

    const cohort = query.cohort
      ? await cohortNames(sql, organizationId, query, period, today, healthRows, retentionRows, {
          prospects: prospectCount,
        })
      : null;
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
    const segmented = tierRows.filter((account) => matchesSegment(account, query));
    const options = segmentOptions(tierRows, query.segment);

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
      health: {
        lifetime: healthRows.lifetime,
        active: healthRows.active,
        atRisk: healthRows.atRisk,
        past: healthRows.past,
        prospects: prospectCount,
      },
      retention: {
        ordered: retentionRows.periodBuyers,
        periodBuyers: retentionRows.periodBuyers,
        oneTwo: retentionRows.oneTwo,
        threePlus: retentionRows.threePlus,
        reorderedAfter: retentionRows.reorderedAfter,
        allTime: retentionRows.allTime,
      },
      firstBuy,
      trends,
      cohort: cohortWithStatus,
      tiers: assignTiers(
        segmented.map((account) => ({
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
      ),
      segmentOptions: options,
      industry: mergeIndustry(industryAccounts, industryRevenue, blank, statusLookup),
      enrichment: enrichment.state === "ready" ? enrichment : null,
      distributorFlows,
    };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

const COUNTING = `
  o.revenue > 0
  AND NOT (o.tags ~* $tag)
  AND (
    (o.ordering_method = 'Direct' AND o.direction = 'direct' AND o.exclude_from_direct = false)
    OR (o.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND o.direction = 'to')
  )
`;

async function methodTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX];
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
         AND NOT (o.tags ~* $3)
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
         AND NOT (tags ~* $3)
         AND (
           (ordering_method = 'Direct' AND direction = 'direct' AND exclude_from_direct = false)
           OR (ordering_method IN ('KEHE', 'UNFI', 'DSD') AND direction = 'to')
         )
       GROUP BY ordering_method`,
      [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX],
    ),
  );
}

async function skuTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX];
  const region = revenueRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const counting = countingSql(3);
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
         AND o.source = $2
         AND ${counting}
         AND ${current}
         AND l.revenue > 0
         ${region}
       GROUP BY 1, 2`,
      params,
    ),
  );
}

async function healthTotals(sql: Sql, organizationId: string, query: SalesQuery, today: string) {
  const built = rolled(organizationId, query, today);
  const result = rows(
    await sql.query(
      `${built.sql}
       SELECT
         COUNT(*)::int AS lifetime,
         COUNT(*) FILTER (WHERE last_ship >= ${built.d90}::date)::int AS active,
         COUNT(*) FILTER (WHERE last_ship < ${built.d90}::date AND last_ship >= ${built.d150}::date)::int AS at_risk,
         COUNT(*) FILTER (WHERE last_ship < ${built.d150}::date)::int AS past
       FROM rolled`,
      built.params,
    ),
  );
  const row = result[0] ?? {};
  return {
    lifetime: num(row.lifetime),
    active: num(row.active),
    atRisk: num(row.at_risk),
    past: num(row.past),
  };
}

async function retentionTotals(sql: Sql, organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const built = retentionRolled(organizationId, query, period);
  const result = rows(
    await sql.query(
      `${built.sql}
       SELECT
         COUNT(*) FILTER (WHERE period_orders >= 1)::int AS period_buyers,
         COUNT(*) FILTER (WHERE ${built.oneTwoWhere})::int AS one_two,
         COUNT(*) FILTER (WHERE period_orders >= 3)::int AS three_plus,
         COUNT(*) FILTER (WHERE period_orders >= 1 AND COALESCE(has_after, false))::int AS reordered_after
       FROM retention`,
      built.params,
    ),
  );
  const row = result[0] ?? {};
  return {
    periodBuyers: num(row.period_buyers),
    oneTwo: num(row.one_two),
    threePlus: num(row.three_plus),
    reorderedAfter: num(row.reordered_after),
    allTime: built.allTime,
  };
}

async function prospectTotal(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId, NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX];
  const region = accountRegion(query.region, params);
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT COUNT(*)::int AS count
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         ${region}
         AND ${prospectPredicate()}`,
      params,
    ),
  );
  return num(result[0]?.count);
}

type TierSource = TierAccount & { industryType: string | null; customerType: string | null };

async function tierAccounts(
  sql: Sql,
  organizationId: string,
  query: SalesQuery,
  period: ResolvedPeriod,
  today: string,
) {
  const params: unknown[] = [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX];
  const region = accountRegion(query.region, params);
  const current = between("o.ship_date", period.from, period.to, params);
  const yearStart = bind(params, addDays(today, -365));
  const yearEnd = bind(params, today);
  const day90 = bind(params, addDays(today, -90));
  const rolling12 = `o.ship_date >= ${yearStart}::date AND o.ship_date <= ${yearEnd}::date`;
  const rolling90 = `o.ship_date >= ${day90}::date AND o.ship_date <= ${yearEnd}::date`;
  const directOrder = `o.ordering_method = 'Direct'
         AND o.direction = 'direct'
         AND o.exclude_from_direct = false
         AND o.revenue > 0
         AND NOT (o.tags ~* $3)
         AND o.ship_date IS NOT NULL`;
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
           AND o.source = $2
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
         AND o.source = $2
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
  const params: unknown[] = [organizationId, REVENUE_ORDER_SOURCE, NON_REVENUE_TAG_REGEX];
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
         AND o.source = $2
         AND ${countingSql(3)}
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
         AND a.source = 'shopify'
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
         AND a.source = 'shopify'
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
  period: ResolvedPeriod,
  today: string,
  health: {
    lifetime: number;
    active: number;
    atRisk: number;
    past: number;
  },
  retention: {
    periodBuyers: number;
    oneTwo: number;
    threePlus: number;
    reorderedAfter: number;
  },
  totals: { prospects: number },
) {
  const cohort = query.cohort;
  if (!cohort) return null;
  if (cohort === "prospects") {
    return { total: totals.prospects, names: await prospectNames(sql, organizationId, query) };
  }
  if (cohort === "ordered" || cohort === "one-two" || cohort === "three-plus" || cohort === "year-recent") {
    const built = retentionRolled(organizationId, query, period);
    const where =
      cohort === "ordered"
        ? "period_orders >= 1"
        : cohort === "one-two"
          ? built.oneTwoWhere
          : cohort === "three-plus"
            ? "period_orders >= 3"
            : "period_orders >= 1 AND COALESCE(has_after, false)";
    const result = rows(
      await sql.query(
        `${built.sql}
         SELECT id, name
         FROM retention
         WHERE ${where}
         ORDER BY name
         LIMIT ${NAME_LIMIT}`,
        built.params,
      ),
    );
    return { total: retentionCohortTotal(cohort, retention), names: result.map(accountName) };
  }
  const built = rolled(organizationId, query, today);
  const where = cohortWhere(cohort, built.d90, built.d150);
  const result = rows(
    await sql.query(
      `${built.sql}
       SELECT id, name
       FROM rolled
       WHERE ${where}
       ORDER BY name
       LIMIT ${NAME_LIMIT}`,
      built.params,
    ),
  );
  return { total: healthCohortTotal(cohort, health), names: result.map(accountName) };
}

function healthCohortTotal(
  cohort: CohortId,
  health: {
    lifetime: number;
    active: number;
    atRisk: number;
    past: number;
  },
) {
  switch (cohort) {
    case "lifetime":
      return health.lifetime;
    case "active":
      return health.active;
    case "at-risk":
      return health.atRisk;
    case "past":
      return health.past;
    default:
      return 0;
  }
}

function retentionCohortTotal(
  cohort: CohortId,
  retention: {
    periodBuyers: number;
    oneTwo: number;
    threePlus: number;
    reorderedAfter: number;
  },
) {
  switch (cohort) {
    case "ordered":
      return retention.periodBuyers;
    case "one-two":
      return retention.oneTwo;
    case "three-plus":
      return retention.threePlus;
    case "year-recent":
      return retention.reorderedAfter;
    default:
      return 0;
  }
}

async function prospectNames(sql: Sql, organizationId: string, query: SalesQuery) {
  const params: unknown[] = [organizationId, NON_REVENUE_TAG_REGEX, SAMPLE_TAG_REGEX];
  const region = accountRegion(query.region, params);
  return rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         ${region}
         AND ${prospectPredicate()}
       ORDER BY a.name
       LIMIT ${NAME_LIMIT}`,
      params,
    ),
  ).map(accountName);
}

function rolled(organizationId: string, query: SalesQuery, today: string) {
  const params: unknown[] = [];
  const org = bind(params, organizationId);
  const tags = bind(params, NON_REVENUE_TAG_REGEX);
  const paid = retailerRevenueOrderSql(tags);
  const d90 = bind(params, addDays(today, -90));
  const d150 = bind(params, addDays(today, -150));
  const year = bind(params, addDays(today, -365));
  const two = bind(params, addDays(today, -730));
  const todaySlot = bind(params, today);
  const region = accountRegion(query.region, params);
  const sql = `WITH rolled AS (
    SELECT
      a.id::text AS id,
      a.name,
      MAX(o.ship_date) AS last_ship,
      COUNT(DISTINCT CASE
        WHEN o.ship_date >= ${year}::date AND o.ship_date <= ${todaySlot}::date THEN
          CASE
            WHEN o.ordering_method IN ('KEHE', 'UNFI') THEN to_char(o.ship_date, 'IYYY-IW')
            ELSE o.id::text
          END
      END)::int AS year_orders,
      BOOL_OR(o.ship_date >= ${d90}::date AND o.ship_date <= ${todaySlot}::date) AS in_90,
      BOOL_OR(o.ship_date >= ${d150}::date AND o.ship_date < ${d90}::date) AS in_at_risk,
      BOOL_OR(o.ship_date >= ${year}::date AND o.ship_date <= ${todaySlot}::date) AS in_year,
      BOOL_OR(o.ship_date >= ${two}::date AND o.ship_date <= ${todaySlot}::date) AS in_two_year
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
  return { sql, params, d90, d150 };
}

function cohortWhere(cohort: CohortId, d90: string, d150: string) {
  switch (cohort) {
    case "lifetime":
      return "TRUE";
    case "active":
      return `last_ship >= ${d90}::date`;
    case "at-risk":
      return `last_ship < ${d90}::date AND last_ship >= ${d150}::date`;
    case "past":
      return `last_ship < ${d150}::date`;
    default:
      return "FALSE";
  }
}

function retentionRolled(organizationId: string, query: SalesQuery, period: ResolvedPeriod) {
  const params: unknown[] = [];
  const org = bind(params, organizationId);
  const source = bind(params, REVENUE_ORDER_SOURCE);
  bind(params, NON_REVENUE_TAG_REGEX);
  const counting = countingSql(3);
  const region = revenueRegion(query.region, params);
  const inPeriod = between("o.ship_date", period.from, period.to, params);
  const allTime = !period.from || !period.to;
  const afterEnd = period.to ? bind(params, period.to) : null;
  const afterOrder = afterEnd ? `o.ship_date > ${afterEnd}::date` : "FALSE";
  const oneTwoWhere = allTime
    ? "lifetime_orders BETWEEN 1 AND 2"
    : "period_orders BETWEEN 1 AND 2 AND NOT COALESCE(has_after, false)";
  const sql = `WITH retention AS (
    SELECT
      a.id::text AS id,
      a.name,
      COUNT(*)::int AS lifetime_orders,
      COUNT(*) FILTER (WHERE ${inPeriod})::int AS period_orders,
      BOOL_OR(${afterOrder}) AS has_after
    FROM orders o
    JOIN accounts a ON a.id = o.account_id
    WHERE o.organization_id = ${org}
      AND o.source = ${source}
      AND ${counting}
      AND o.ship_date IS NOT NULL
      ${region}
    GROUP BY a.id, a.name
  )`;
  return { sql, params, oneTwoWhere, allTime };
}

function prospectPredicate() {
  return `NOT EXISTS (
    SELECT 1 FROM orders o
    WHERE o.account_id = a.id
      AND o.organization_id = $1
      AND o.ship_date IS NOT NULL
      AND ${retailerRevenueOrderSql("$2")}
  )
  AND (
    (${resolvedCustomerSql()}) ILIKE '%prospect%'
    OR EXISTS (
      SELECT 1 FROM orders s
      WHERE s.account_id = a.id
        AND s.organization_id = $1
        AND s.source = 'shopify'
        AND s.tags ~* $3
    )
  )`;
}

function countingSql(tagSlot: number) {
  return COUNTING.replaceAll("$tag", `$${tagSlot}`);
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

function buildMethods(methodRows: SqlRow[], everRows: SqlRow[], query: SalesQuery, period: ResolvedPeriod): MethodCard[] {
  const ever = new Map(everRows.map((row) => [text(row.ordering_method), num(row.orders)]));
  const labels = ["Direct", "DSD", "KEHE", "UNFI"] as const;
  return labels.map((label) => {
    const matched = methodRows.filter((row) => matchesMethod(row, label));
    const revenue = matched.reduce((sum, row) => sum + num(row.revenue), 0);
    const orders = matched.reduce((sum, row) => sum + num(row.orders), 0);
    const inView = matched.reduce((sum, row) => sum + num(row.in_view), 0);
    const priorRevenue = period.compareFrom ? matched.reduce((sum, row) => sum + num(row.prior_revenue), 0) : null;
    return {
      label,
      revenue,
      orders,
      priorRevenue,
      share: null,
      status: methodStatus(label, query.region, orders, inView, ever.get(label) ?? 0),
    };
  });
}

function matchesMethod(row: SqlRow, label: MethodCard["label"]) {
  if (label === "Direct") {
    return text(row.ordering_method) === "Direct" && text(row.direction) === "direct" && !row.exclude_from_direct;
  }
  return text(row.ordering_method) === label && text(row.direction) === "to";
}

function methodStatus(
  label: MethodCard["label"],
  region: SalesQuery["region"],
  orders: number,
  inView: number,
  ever: number,
): MethodStatus {
  if (label !== "Direct" && region !== "nationwide") {
    return ever > 0 ? "not-in-region" : "none-landed";
  }
  if (orders > 0) return "ready";
  if (ever === 0) return "none-landed";
  if (inView === 0) return "none-in-view";
  return "none-in-period";
}

function unclassifiedInPeriod(methodRows: SqlRow[], period: ResolvedPeriod) {
  if (!period.from) {
    return methodRows
      .filter((row) => text(row.ordering_method) === "Unclassified")
      .reduce((sum, row) => sum + num(row.in_view), 0);
  }
  return methodRows
    .filter((row) => text(row.ordering_method) === "Unclassified")
    .reduce((sum, row) => sum + num(row.orders), 0);
}

function unclassifiedRevenueInPeriod(methodRows: SqlRow[], period: ResolvedPeriod) {
  const filtered = methodRows.filter((row) => text(row.ordering_method) === "Unclassified");
  if (!period.from) {
    return filtered.reduce((sum, row) => sum + num(row.revenue), 0);
  }
  return filtered.reduce((sum, row) => sum + num(row.revenue), 0);
}

function foldLines(skuRows: SqlRow[]) {
  const bySku = new Map<string, { sku: string; revenue: number; skuCode: string | null; titles: string[] }>();
  for (const row of skuRows) {
    const skuCode = text(row.sku);
    const title = text(row.title);
    const key = skuCode || title || "No SKU";
    const current = bySku.get(key) ?? { sku: skuCode || title || "No SKU", revenue: 0, skuCode: skuCode || null, titles: [] };
    current.revenue += num(row.revenue);
    if (title) current.titles.push(title);
    bySku.set(key, current);
  }
  const skus = [...bySku.values()]
    .map((item) => ({ sku: item.sku, revenue: item.revenue, family: familyOf(item) }))
    .sort((a, b) => b.revenue - a.revenue || a.sku.localeCompare(b.sku));
  const totals = new Map<ProductFamily, number>(productFamilies.map((family) => [family, 0]));
  for (const item of skus) totals.set(item.family, (totals.get(item.family) ?? 0) + item.revenue);
  return {
    skus: skus.map((item) => ({ sku: item.sku, revenue: item.revenue })),
    families: productFamilies.map((family) => ({ family, revenue: totals.get(family) ?? 0 })),
    lineRevenue: skus.reduce((sum, item) => sum + item.revenue, 0),
  };
}

function familyOf(item: { skuCode: string | null; titles: string[] }) {
  return productFamily(item.skuCode, item.titles.join(" "));
}

function matchesSegment(account: TierSource, query: SalesQuery) {
  if (!query.segmentValue) return true;
  const value = query.segment === "industry" ? account.industryType : account.customerType;
  if (query.segmentValue === BLANK_SEGMENT) return !value;
  return value === query.segmentValue;
}

function segmentOptions(accounts: TierSource[], segment: SalesQuery["segment"]) {
  const values = new Set<string>();
  for (const account of accounts) {
    const value = segment === "industry" ? account.industryType : account.customerType;
    values.add(value ?? BLANK_SEGMENT);
  }
  return [...values].sort((a, b) => segmentLabel(a).localeCompare(segmentLabel(b)));
}

function mergeIndustry(
  accountRows: SqlRow[],
  revenueRows: SqlRow[],
  blank: { total: number; names: AccountName[] },
  statusLookup: AccountStatusLookup,
): IndustryRow[] {
  const blankNames = blank.names.map((account) => ({
    ...account,
    accountStatus: lookupAccountStatus(statusLookup, account),
  }));
  const blankBlock = { total: blank.total, names: blankNames };
  const revenueByType = new Map(revenueRows.map((row) => [text(row.industry), num(row.revenue)]));
  const seen = new Set<string>();
  const merged: IndustryRow[] = [];
  for (const row of accountRows) {
    const type = text(row.industry);
    seen.add(type);
    merged.push({
      type: type || "Needs a type",
      accounts: num(row.accounts),
      revenue: revenueByType.get(type) ?? 0,
      share: 0,
      blankNames: type ? [] : blankBlock.names,
      blankTotal: type ? 0 : blankBlock.total,
    });
  }
  for (const [type, revenue] of revenueByType) {
    if (seen.has(type) || revenue <= 0) continue;
    merged.push({
      type: type || "Needs a type",
      accounts: 0,
      revenue,
      share: 0,
      blankNames: type ? [] : blankBlock.names,
      blankTotal: type ? 0 : blankBlock.total,
    });
  }
  const total = merged.reduce((sum, row) => sum + row.revenue, 0);
  for (const row of merged) row.share = total > 0 ? row.revenue / total : 0;
  return merged.sort((a, b) => {
    if (a.type === "Needs a type") return -1;
    if (b.type === "Needs a type") return 1;
    return b.revenue - a.revenue || a.type.localeCompare(b.type);
  });
}

function accountName(row: SqlRow): AccountName {
  return { id: text(row.id), name: text(row.name) || "Unnamed account" };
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
