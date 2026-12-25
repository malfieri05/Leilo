import { cacheLife, cacheTag } from "next/cache";
import { DAY_180_COHORT, DIRECT_REST, DIRECT_SOURCES, GOAL_RETAILERS, POD_WINDOW_DAYS } from "@/config/goals";
import { dataGeneration, withGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, leiloOrganizationId, type Sql } from "@/lib/db";
import { asRows, blank, num, str } from "@/lib/directory/db-access";
import { buildCtes, hubspotTypeSql, industrySql } from "@/lib/directory/sql";
import type { DirectoryScope } from "@/lib/directory/types";
import { goalActiveCustomerCount, type CustomerCounts, type CustomerCountSource } from "@/lib/goals/adapters/active-customer-count";
import { goalAvgRevenuePerLocation, type AvgRevenuePerLocation } from "@/lib/goals/adapters/avg-revenue-per-location";
import { buildRetention, sameDayIn, type PaidRow, type RetentionReport, type SelfChains } from "@/lib/goals/retention";
import { territorySql } from "@/lib/goals/territory";
import { TERRITORIES } from "@/lib/goals/model";
import { packJson, unpackJson } from "@/lib/packed-json";
import { loadReorderSnapshot, queryReorder } from "@/lib/reorder/load";
import { isOverdue, isPast } from "@/lib/reorder/model";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { loadChannelPods } from "@/lib/sources/channel-pods";
import { hubspotOverviewToSql, hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { keheFillOrderSql } from "@/lib/sources/kehe-fill";
import { directLandedStateSql } from "@/lib/sources/landed-state";
import { addDays, productFamily, type RegionKey } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import { SELF_CHAIN_CTE } from "@/lib/sources/self-distribution";

/** One day's sales for one mix of channel, territory, Direct source and DSD partner. */
export type RevenueFact = {
  day: string;
  channel: string;
  territory: string;
  /** Direct only: airgoods, reprally or wholesale. */
  source: string | null;
  /** DSD only: the distributor's HubSpot company ID, and the state it shipped to. */
  company: string | null;
  state: string | null;
  revenue: number;
};
export type DayValue = { day: string; value: number };
export type FillFact = { day: string; ordered: number; shipped: number };

/** Numbers that are a level on a day, not a sum over days. */
export type LevelFacts = {
  day: string;
  customers: CustomerCounts;
  customersFrom: CustomerCountSource;
  /** The day a saved count was taken. */
  customersSavedOn: string | null;
  pods: CustomerCounts;
  avgRevenue: AvgRevenuePerLocation;
  overdue: number;
  day180: { locations: number; reordered: number; rate: number | null };
};

export type GoalFacts = {
  /** The goal year. Baselines are the year before. */
  year: number;
  today: string;
  /** The goal year has begun. */
  started: boolean;
  revenue: RevenueFact[];
  products: (DayValue & { family: string })[];
  keheFill: FillFact[];
  retailers: Record<string, { revenue: DayValue[]; fill: FillFact[] }>;
  /** Dec 31 of the baseline year, or today while that year is still running. */
  baseline: LevelFacts;
  now: LevelFacts;
  /** This date a year ago. Null until the goal year starts. */
  yearAgo: LevelFacts | null;
  retention: RetentionReport;
  /** Companies a DSD goal can count: those with sales in either year, and every distributor in HubSpot. */
  distributors: { id: string; name: string; state: string | null }[];
};

/** Every ARK number the Goals page uses, for one goal year, from the shared cache. */
export async function loadGoalFacts(year: number, today: string): Promise<GoalFacts> {
  return unpackJson(await dataGeneration().then((generation) => cachedGoalFactsFor(generation, year, today)));
}

async function cachedGoalFactsFor(generation: number, year: number, today: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  // The shared helpers (average revenue per location, customer count) read the data version: pass this one down.
  return packJson(await withGeneration(generation, () => queryGoalFacts(sql, organizationId, year, today)));
}

export async function queryGoalFacts(sql: Sql, organizationId: string, year: number, today: string): Promise<GoalFacts> {
  const from = `${year - 1}-01-01`;
  const lastDay = `${year}-12-31`;
  const to = today < lastDay ? today : lastDay;
  const started = today >= `${year}-01-01`;
  const lastYearEnd = `${year - 1}-12-31`;
  const levels = (day: string) => levelFacts(sql, organizationId, day, today);
  const [revenue, products, keheFill, retailers, baseline, now, yearAgo, retention, distributors] = await Promise.all([
    revenueFacts(sql, organizationId, from, to),
    productFacts(sql, organizationId, from, to),
    fillFacts(sql, organizationId, from, to, null),
    Promise.all(GOAL_RETAILERS.map(async ({ id }) => [id, await retailerFacts(sql, organizationId, id, from, to)] as const)),
    levels(started ? lastYearEnd : to),
    started ? levels(to) : null,
    started ? levels(sameDayIn(year - 1, to)) : null,
    retentionFacts(sql, organizationId, year, to),
    distributorList(sql, organizationId, from),
  ]);
  return {
    year,
    today,
    started,
    revenue,
    products,
    keheFill,
    retailers: Object.fromEntries(retailers),
    baseline,
    now: now ?? baseline,
    yearAgo,
    retention,
    distributors,
  };
}

async function revenueFacts(sql: Sql, organizationId: string, from: string, to: string): Promise<RevenueFact[]> {
  const state = directLandedStateSql();
  const sources = DIRECT_SOURCES.map(({ id, tag }) => `WHEN o.tags ~* '\\m${tag}\\M' THEN '${id}'`).join(" ");
  const rows = asRows(
    await sql.query(
      `SELECT o.ship_date::text AS day, o.ordering_method AS channel, ${territorySql(state)} AS territory,
              CASE WHEN o.ordering_method = 'Direct' THEN CASE ${sources} ELSE '${DIRECT_REST.id}' END END AS source,
              CASE WHEN o.ordering_method = 'DSD' THEN a.external_id END AS company,
              CASE WHEN o.ordering_method = 'DSD' THEN ${state} END AS state,
              SUM(o.revenue) AS revenue
       FROM orders o LEFT JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1 AND ${hubspotOverviewToSql("o")} AND o.ship_date BETWEEN $2::date AND $3::date
       GROUP BY 1, 2, 3, 4, 5, 6 ORDER BY 1`,
      [organizationId, from, to],
    ),
  );
  return rows.map((row) => ({
    day: str(row.day),
    channel: str(row.channel),
    territory: str(row.territory),
    source: blank(row.source),
    company: blank(row.company),
    state: blank(row.state),
    revenue: num(row.revenue),
  }));
}

/** Line revenue by product type, as on the Sales overview. */
async function productFacts(sql: Sql, organizationId: string, from: string, to: string) {
  const rows = asRows(
    await sql.query(
      `SELECT o.ship_date::text AS day, COALESCE(NULLIF(btrim(l.sku), ''), '') AS sku, COALESCE(l.product_type, '') AS title,
              SUM(l.revenue) AS revenue
       FROM order_lines l JOIN orders o ON o.id = l.order_id
       WHERE o.organization_id = $1 AND ${hubspotOverviewToSql("o")} AND o.ship_date BETWEEN $2::date AND $3::date AND l.revenue > 0
       GROUP BY 1, 2, 3`,
      [organizationId, from, to],
    ),
  );
  const totals = new Map<string, { day: string; family: string; value: number }>();
  for (const row of rows) {
    const day = str(row.day);
    const family = productFamily(str(row.sku), str(row.title));
    const key = `${day} ${family}`;
    const entry = totals.get(key) ?? { day, family, value: 0 };
    entry.value += num(row.revenue);
    totals.set(key, entry);
  }
  return [...totals.values()].sort((a, b) => a.day.localeCompare(b.day));
}

const chainIdsCte = `chain AS (
  SELECT id FROM accounts WHERE organization_id = $1 AND source = 'hubspot' AND external_id = $4
  UNION
  SELECT a.id FROM accounts a JOIN chain c ON a.parent_account_id = c.id
)`;

/** Units KEHE's stores ordered and got, by report week. */
async function fillFacts(sql: Sql, organizationId: string, from: string, to: string, chain: string | null): Promise<FillFact[]> {
  const rows = asRows(
    await sql.query(
      `${chain ? `WITH RECURSIVE ${chainIdsCte}` : ""}
       SELECT o.report_week::text AS day, SUM(o.product_ordered) AS ordered, SUM(o.product_shipped) AS shipped
       FROM orders o
       WHERE o.organization_id = $1 AND ${keheFillOrderSql("o")} AND o.report_week BETWEEN $2::date AND $3::date
         ${chain ? "AND o.account_id IN (SELECT id FROM chain)" : ""}
       GROUP BY 1 ORDER BY 1`,
      chain ? [organizationId, from, to, chain] : [organizationId, from, to],
    ),
  );
  return rows.map((row) => ({ day: str(row.day), ordered: num(row.ordered), shipped: num(row.shipped) }));
}

async function retailerFacts(sql: Sql, organizationId: string, chain: string, from: string, to: string) {
  const [revenue, fill] = await Promise.all([
    sql.query(
      `WITH RECURSIVE ${chainIdsCte}
       SELECT o.ship_date::text AS day, SUM(o.revenue) AS value
       FROM orders o
       WHERE o.organization_id = $1 AND ${hubspotRetailerPaidSql("o")} AND o.ship_date BETWEEN $2::date AND $3::date
         AND o.account_id IN (SELECT id FROM chain)
       GROUP BY 1 ORDER BY 1`,
      [organizationId, from, to, chain],
    ),
    fillFacts(sql, organizationId, from, to, chain),
  ]);
  return { revenue: asRows(revenue).map((row) => ({ day: str(row.day), value: num(row.value) })), fill };
}

async function levelFacts(sql: Sql, organizationId: string, day: string, today: string): Promise<LevelFacts> {
  const podsIn = (region: RegionKey) =>
    loadChannelPods(sql, organizationId, { region, from: addDays(day, 1 - POD_WINDOW_DAYS), to: day, channel: "all", partner: null }).then(
      (pods) => pods.canPods + pods.mixPods + pods.extractPods + pods.flakesPods,
    );
  const [customers, all, southeast, california, avgRevenue, reorder, day180] = await Promise.all([
    goalActiveCustomerCount({ sql, organizationId, asOf: day, today }),
    podsIn("nationwide"),
    podsIn("southeast"),
    podsIn("california"),
    goalAvgRevenuePerLocation({ sql, organizationId, asOf: day }),
    // Today's overdue list is the Reorder Radar's shared result; another day only needs the overdue rows.
    day === today
      ? loadReorderSnapshot(today).then((result) => {
          if (result.state !== "ready") throw new Error(result.state === "error" ? result.message : "The database is not connected.");
          return result.data;
        })
      : queryReorder(sql, organizationId, day, { runRates: false }),
    day180Facts(sql, organizationId, day),
  ]);
  return {
    day,
    customers: customers.counts,
    customersFrom: customers.source,
    customersSavedOn: customers.savedOn ?? null,
    // The Sales pages' "nationwide" is every state; the goals' is the states outside the other two.
    pods: { all, southeast, california, nationwide: all - southeast - california },
    avgRevenue,
    overdue: reorder.rows.filter((row) => row.channel === "Direct" && isOverdue(row) && !isPast(row)).length,
    day180,
  };
}

/** Direct locations whose first Direct order was 180 to 545 days before `day`, and how many ordered again within 180. */
async function day180Facts(sql: Sql, organizationId: string, day: string): Promise<LevelFacts["day180"]> {
  const [row] = asRows(
    await sql.query(
      `WITH days AS (
         SELECT DISTINCT o.account_id, o.ship_date
         FROM orders o JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1 AND o.ordering_method = 'Direct' AND o.revenue > 0 AND o.ship_date <= $2::date
           AND ${hubspotRetailerPaidSql("o")} ${excludeDistributorAccountSql("a")}
       ), firsts AS (SELECT account_id, MIN(ship_date) AS first FROM days GROUP BY 1)
       SELECT COUNT(*)::int AS locations,
              COUNT(*) FILTER (WHERE EXISTS (
                SELECT 1 FROM days d WHERE d.account_id = f.account_id AND d.ship_date > f.first AND d.ship_date <= f.first + ${DAY_180_COHORT.within}
              ))::int AS reordered
       FROM firsts f WHERE f.first BETWEEN $3::date AND $4::date`,
      [organizationId, day, addDays(day, -DAY_180_COHORT.from), addDays(day, -DAY_180_COHORT.to)],
    ),
  );
  const locations = num(row?.locations);
  const reordered = num(row?.reordered);
  return { locations, reordered, rate: locations ? reordered / locations : null };
}

async function retentionFacts(sql: Sql, organizationId: string, year: number, today: string): Promise<RetentionReport> {
  const scope: DirectoryScope = {
    region: "nationwide",
    range: "custom",
    periodLabel: "",
    from: "2022-01-01",
    to: today,
    compareFrom: null,
    compareTo: null,
    today,
    asOf: today,
  };
  const ctes = buildCtes({ organizationId, scope });
  const industry = "LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id";
  const [paid, stores] = await Promise.all([
    sql.query(
      `${ctes.text}
       SELECT p.loc_id::text AS loc, p.root_id::text AS root, p.ship_date::text AS day, p.revenue, p.channel, p.partner
       FROM paid p WHERE p.ship_date BETWEEN '2022-01-01' AND $${ctes.params.length + 1}::date`,
      [...ctes.params, today],
    ),
    sql.query(
      `${ctes.text}, ${SELF_CHAIN_CTE}
       SELECT a.id::text AS id, t.root_id::text AS root, ${industrySql("h", "a")} AS industry, ${hubspotTypeSql("h", "a")} AS type,
              s.root_id IS NOT NULL AS self
       FROM tree t JOIN accounts a ON a.id = t.id
       LEFT JOIN self_chain s ON s.root_id = t.root_id
       ${industry}`,
      ctes.params,
    ),
  ]);
  const locations = new Map(asRows(stores).map((row) => [str(row.id), row]));
  const isDistributor = (id: string) => {
    const row = locations.get(id);
    return /distribut/i.test(str(row?.industry)) || /distributor/i.test(str(row?.type));
  };
  const rows: PaidRow[] = asRows(paid)
    .filter((row) => !isDistributor(str(row.loc)))
    .map((row) => ({
      loc: str(row.loc),
      root: str(row.root),
      day: str(row.day),
      revenue: num(row.revenue),
      channel: str(row.channel),
      partner: str(row.partner),
      self: locations.get(str(row.loc))?.self === true,
    }));
  const ordering = new Set(rows.map((row) => row.loc));
  const chains: SelfChains = {};
  for (const [id, row] of locations) {
    if (row.self !== true || isDistributor(id)) continue;
    const root = str(row.root);
    // The parent is a store only when it orders itself.
    if (id !== root || ordering.has(id)) (chains[root] ??= []).push(id);
  }
  return buildRetention(rows, chains, year, today);
}

async function distributorList(sql: Sql, organizationId: string, from: string) {
  const rows = asRows(
    await sql.query(
      `SELECT a.external_id AS id, a.name, NULLIF(a.state_code, '') AS state FROM accounts a
       WHERE a.organization_id = $1 AND a.source = 'hubspot' AND (
         a.customer_type ILIKE '%distributor%' OR EXISTS (
           SELECT 1 FROM orders o WHERE o.account_id = a.id AND o.ordering_method = 'DSD' AND ${hubspotOverviewToSql("o")} AND o.ship_date >= $2::date
         )
       ) ORDER BY a.name`,
      [organizationId, from],
    ),
  );
  return rows.map((row) => ({ id: str(row.id), name: str(row.name), state: blank(row.state) }));
}

/** Customer counts the page may save for today. Only HubSpot's own current count is saved. */
export function countsToSave(facts: GoalFacts): CustomerCounts | null {
  return facts.now.customersFrom === "hubspot" && TERRITORIES.every((territory) => facts.now.customers[territory] > 0) ? facts.now.customers : null;
}
