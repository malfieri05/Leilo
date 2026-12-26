import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import {
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
  resolvedIndustryType,
} from "@/lib/sources/direct-model";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { dsdThroughPredicate } from "@/lib/sources/dsd-model";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import {
  accumulateAssortment,
  assortmentCoverage,
  channelUpsellFit,
  competitionRanks,
  isHighVolume,
} from "@/lib/sources/leads-model";
import { SPINS_COMPETITOR_BRANDS } from "@/lib/sources/spins-model";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import { lookupAccountStatus, requireAccountStatusLookup } from "@/lib/sources/account-status";
import { shiftMonths } from "@/lib/sources/cohort-retention";
import { shipStateRegionSql, storeRegionSql } from "@/lib/sources/landed-state";
import { type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type LeadChannel = "KEHE" | "Direct" | "DSD";

export type LeadAccount = {
  name: string;
  companyName: string;
  lastShip: string | null;
  /** Primary sort/display revenue for this row (lifetime on channel for Past). */
  revenue: number;
  revenueChannel: number;
  revenueAllChannels: number;
  /** Period-scoped revenue when it differs from the sort column (Past rows). */
  revenueInPeriod: number | null;
  industry: string;
  accountStatus: string | null;
};

export type LeadCohort = { total: number; rows: LeadAccount[] };

export type ShipperAccount = {
  name: string;
  revenue: number;
  industry: string;
  coverage: string;
  accountStatus: string | null;
};

export type UpsellAccount = {
  name: string;
  revenue: number;
  industry: string;
  coverage: string;
  missing: string[];
  accountStatus: string | null;
};

export type LeadsOverview =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | {
      state: "ready";
      atRisk: Record<LeadChannel, LeadCohort>;
      past: Record<LeadChannel, LeadCohort>;
      shippers: Record<LeadChannel, { total: number; rows: ShipperAccount[] }>;
      upsells: Record<LeadChannel, { total: number; rows: UpsellAccount[] }>;
      competitors: string[];
    };

const CHANNELS: LeadChannel[] = ["KEHE", "Direct", "DSD"];
const COHORT_CAP = 40;
const UPSELL_CAP = 25;

export async function loadLeads(region: RegionKey, period: ResolvedPeriod): Promise<LeadsOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    await seedCompetitors(sql, organizationId);
    // The competitor list stays live: one added on this page shows at once. The lists are shared per data version.
    // All time has no end date; its lists end today (UTC), so the day is part of the saved result's key.
    const asOf = period.to ?? new Date().toISOString().slice(0, 10);
    const [lists, competitors] = await Promise.all([
      dataGeneration().then((generation) => cachedLeadListsFor(generation, region, period, asOf)),
      listCompetitors(sql, organizationId),
    ]);
    return { state: "ready", ...lists, competitors };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** At Risk, Past, Shipper and Upsell lists for every channel. Fails rather than saving a half-loaded result. */
async function cachedLeadListsFor(generation: number, region: RegionKey, period: ResolvedPeriod, asOf: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  const organizationId = await leiloOrganizationId(sql);
  const skuNames = await loadSkuDisplayMap(sql, organizationId);
  const [channels, statusLookup] = await Promise.all([
    Promise.all(CHANNELS.map((channel) => loadChannel(sql, organizationId, channel, region, period, asOf, skuNames))),
    requireAccountStatusLookup(sql, organizationId),
  ]);
  const withStatus = <T extends { name: string }>(row: T) => ({
    ...row,
    accountStatus: lookupAccountStatus(statusLookup, row),
  });
  const atRisk = {} as Record<LeadChannel, LeadCohort>;
  const past = {} as Record<LeadChannel, LeadCohort>;
  const shippers = {} as Record<LeadChannel, { total: number; rows: ShipperAccount[] }>;
  const upsells = {} as Record<LeadChannel, { total: number; rows: UpsellAccount[] }>;
  channels.forEach((channel, index) => {
    const key = CHANNELS[index];
    atRisk[key] = { total: channel.atRisk.total, rows: channel.atRisk.rows.map(withStatus) };
    past[key] = { total: channel.past.total, rows: channel.past.rows.map(withStatus) };
    shippers[key] = { total: channel.shippers.total, rows: channel.shippers.rows.map(withStatus) };
    upsells[key] = { total: channel.upsells.total, rows: channel.upsells.rows.map(withStatus) };
  });
  return { atRisk, past, shippers, upsells };
}

async function loadChannel(
  sql: Sql,
  organizationId: string,
  channel: LeadChannel,
  region: RegionKey,
  period: ResolvedPeriod,
  asOf: string,
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const [atRisk, past, assortment] = await Promise.all([
    cohort(sql, organizationId, channel, region, period, "at-risk"),
    cohort(sql, organizationId, channel, region, period, "past"),
    assortmentLists(sql, organizationId, channel, region, period, asOf, skuNames),
  ]);
  return { atRisk, past, shippers: assortment.shippers, upsells: assortment.upsells };
}

async function cohort(
  sql: Sql,
  organizationId: string,
  channel: LeadChannel,
  region: RegionKey,
  period: ResolvedPeriod,
  kind: "at-risk" | "past",
) {
  const listParams: unknown[] = [organizationId];
  const listWhere = channelWhere(channel, region, listParams);
  const current = between("o.ship_date", period.from, period.to, listParams);
  const listWindow = typeWindow(kind);
  const rows = asRows(
      await sql.query(
        `WITH ${hubspotIndustryCte()},
         rolled AS (
           SELECT
             a.name,
             MAX(o.ship_date) AS last_ship,
             COALESCE(SUM(o.revenue), 0) AS revenue_lifetime,
             COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue_period,
             (
               SELECT COALESCE(SUM(rev.revenue), 0)
               FROM orders rev
               WHERE rev.organization_id = $1
                 AND rev.account_id = a.id
                 AND rev.ship_date IS NOT NULL
                 AND ${retailerRevenueOrderSql("rev")}
             ) AS revenue_all,
             ${resolvedIndustrySql()} AS industry,
             NULLIF(btrim(${resolvedCustomerSql()}), '') AS customer_type
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${listWhere}
           GROUP BY a.id, a.name, ${resolvedIndustrySql()}, ${resolvedCustomerSql()}
         )
         SELECT
           name,
           last_ship::text AS last_ship,
           revenue_lifetime,
           revenue_period,
           revenue_all,
           industry,
           COUNT(*) OVER ()::int AS total
         FROM rolled
         WHERE ${listWindow}
         ORDER BY ${kind === "past" ? "revenue_lifetime" : "revenue_period"} DESC, name
         LIMIT ${COHORT_CAP}`,
        listParams,
      ),
    );
  return {
    total: num(rows[0]?.total),
    rows: rows.map((row) => {
      const lifetime = num(row.revenue_lifetime);
      const inPeriod = num(row.revenue_period);
      const past = kind === "past";
      const companyName = text(row.name);
      const channelRevenue = past ? lifetime : inPeriod;
      return {
        name: companyName,
        companyName,
        lastShip: text(row.last_ship) || null,
        revenue: channelRevenue,
        revenueChannel: channelRevenue,
        revenueAllChannels: num(row.revenue_all),
        revenueInPeriod: past ? inPeriod : null,
        industry: resolvedIndustryType(text(row.industry), null),
        accountStatus: null,
      };
    }),
  };
}

async function assortmentLists(
  sql: Sql,
  organizationId: string,
  channel: LeadChannel,
  region: RegionKey,
  period: ResolvedPeriod,
  asOf: string,
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const accountParams: unknown[] = [organizationId];
  const accountWhere = channelWhere(channel, region, accountParams);
  const current = between("o.ship_date", period.from, period.to, accountParams);
  const skuFrom = shiftMonths(asOf, -6);
  const skuFromSlot = bind(accountParams, skuFrom);
  const skuToSlot = bind(accountParams, asOf);
  // shortcut: Key/New/Mature are HubSpot's current paid customers; update when the Type dropdown changes
  const currentTypes = `lower(btrim(${resolvedCustomerSql()})) IN ('key customer', 'new customer', 'mature customer')`;
  const accountRows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       active AS (
         SELECT
           a.id,
           a.name,
           COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue,
           ${resolvedIndustrySql()} AS industry
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${accountWhere}
           AND ${currentTypes}
         GROUP BY a.id, a.name, ${resolvedIndustrySql()}
       ),
       carried AS (
         SELECT
           o.account_id,
           l.sku,
           COALESCE(l.product_type, '') AS title
         FROM orders o
         JOIN order_lines l ON l.order_id = o.id
         LEFT JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND o.ship_date >= ${skuFromSlot}::date
           AND o.ship_date <= ${skuToSlot}::date
           AND l.sku IS NOT NULL
           AND btrim(l.sku) <> ''
           AND ${accountWhere}
       )
       SELECT
         active.name,
         active.revenue,
         active.industry,
         COALESCE(
           json_agg(json_build_object('sku', carried.sku, 'title', carried.title))
             FILTER (WHERE carried.sku IS NOT NULL),
           '[]'::json
         ) AS lines
       FROM active
       LEFT JOIN carried ON carried.account_id = active.id
       GROUP BY active.id, active.name, active.revenue, active.industry`,
      accountParams,
    ),
  );

  const accounts = accountRows.map((row) => {
    const industry = resolvedIndustryType(text(row.industry), null);
    const lines = linePairs(row.lines).map((line) => ({
      sku: line.sku,
      title: resolveSkuDisplayName(line.sku, line.title, skuNames),
    }));
    const carried = accumulateAssortment(lines);
    return {
      name: text(row.name),
      revenue: num(row.revenue),
      industry,
      carried,
    };
  });
  const highVolume = highVolumeIds(accounts);
  // Locations ranked by period revenue (highest first).
  const ranked = accounts
    .filter((account) => highVolume.has(account.name))
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));

  const shipperRows = ranked
    .filter((account) => account.carried.cans.size > 0 || account.carried.powders.size > 0)
    .map((account) => ({
      name: account.name,
      revenue: account.revenue,
      industry: account.industry,
      coverage: assortmentCoverage(account.carried),
      accountStatus: null,
    }));

  const upsellRows = ranked
    .map((account) => {
      const fit = channelUpsellFit(channel, account.industry, account.carried);
      return { account, fit };
    })
    .filter((row) => row.fit.qualify)
    .map(({ account, fit }) => ({
      name: account.name,
      revenue: account.revenue,
      industry: account.industry,
      coverage: fit.coverage,
      missing: fit.missing.slice(0, 8),
      accountStatus: null,
    }));

  return {
    shippers: { total: shipperRows.length, rows: shipperRows.slice(0, UPSELL_CAP) },
    upsells: { total: upsellRows.length, rows: upsellRows.slice(0, UPSELL_CAP) },
  };
}

function linePairs(value: unknown): { sku: string; title: string }[] {
  if (typeof value === "string") {
    try {
      return linePairs(JSON.parse(value));
    } catch {
      return [];
    }
  }
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (!item || typeof item !== "object") return null;
      const row = item as Record<string, unknown>;
      const sku = text(row.sku);
      if (!sku) return null;
      return { sku, title: text(row.title) };
    })
    .filter((item): item is { sku: string; title: string } => item != null);
}

function highVolumeIds(accounts: { name: string; revenue: number; industry: string }[]) {
  const flagged = new Set<string>();
  const byRevenue = [...accounts].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  competitionRanks(byRevenue.map((account) => account.revenue)).forEach((rank, index) => {
    if (isHighVolume(rank, byRevenue.length)) flagged.add(byRevenue[index].name);
  });
  const groups = new Map<string, typeof accounts>();
  for (const account of accounts) {
    if (account.industry === "Needs a type") continue;
    const group = groups.get(account.industry) ?? [];
    group.push(account);
    groups.set(account.industry, group);
  }
  for (const group of groups.values()) {
    const sorted = [...group].sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
    competitionRanks(sorted.map((account) => account.revenue)).forEach((rank, index) => {
      if (isHighVolume(rank, sorted.length)) flagged.add(sorted[index].name);
    });
  }
  return flagged;
}

function typeWindow(kind: "at-risk" | "past") {
  const label = kind === "past" ? "past customer" : "at risk customer";
  return `lower(btrim(customer_type)) = '${label}'`;
}

function channelWhere(channel: LeadChannel, region: RegionKey, params: unknown[]) {
  if (channel === "KEHE") {
    return `${channelThroughPredicate("KEHE")} ${storeRegionSql(region, params)}`;
  }
  if (channel === "DSD") return `${dsdThroughPredicate()} ${storeRegionSql(region, params)}`;
  return `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(region, params)}`;
}

const STARTER_COMPETITORS = ["Kaviva", "Melo", "Kava Haven", "Recess"];

async function seedCompetitors(sql: Sql, organizationId: string) {
  const existing = first(
    await sql.query(`SELECT COUNT(*)::int AS total FROM lead_competitors WHERE organization_id = $1`, [organizationId]),
  );
  if (num(existing.total) > 0) return;
  await sql.query(
    `INSERT INTO lead_competitors (organization_id, name)
     SELECT $1, name FROM unnest($2::text[]) AS name
     ON CONFLICT (organization_id, name) DO NOTHING`,
    [organizationId, STARTER_COMPETITORS],
  );
}

async function listCompetitors(sql: Sql, organizationId: string) {
  const rows = asRows(
    await sql.query(
      `SELECT name FROM lead_competitors WHERE organization_id = $1 ORDER BY name`,
      [organizationId],
    ),
  );
  const names = new Set<string>(SPINS_COMPETITOR_BRANDS);
  for (const row of rows) names.add(text(row.name));
  return [...names].sort((left, right) => left.localeCompare(right));
}

export type CompetitorDoor = {
  name: string;
  address: string | null;
  city: string | null;
  region: string | null;
  website: string | null;
  phone: string | null;
  industryType: string | null;
  competitor: string;
};

export async function loadCompetitorDoors(filters: {
  competitor: string;
  state: string;
  industry: string;
}): Promise<CompetitorDoor[]> {
  const competitor = filters.competitor.trim();
  if (!competitor || !hasDatabase()) return [];
  const sql = getSql();
  if (!sql) return [];
  await ensureSchema();
  const organizationId = await leiloOrganizationId(sql);
  const rows = asRows(
    await sql.query(
      `SELECT d.name, d.address, d.city, d.region, d.website, d.phone, d.industry_type, d.channel
       FROM store_locator_doors d
       WHERE d.organization_id = $1
         AND lower(btrim(d.channel)) = lower($2)
         AND ($3 = '' OR upper(btrim(COALESCE(d.region, ''))) = upper($3))
         AND ($4 = '' OR lower(btrim(COALESCE(d.industry_type, ''))) = lower($4))
         AND NOT EXISTS (
           SELECT 1 FROM accounts a
           WHERE a.organization_id = d.organization_id
             AND lower(btrim(a.name)) = lower(btrim(d.name))
         )
       ORDER BY d.name
       LIMIT 100`,
      [organizationId, competitor, filters.state.trim(), filters.industry.trim()],
    ),
  );
  return rows.map((row) => ({
    name: text(row.name),
    address: text(row.address) || null,
    city: text(row.city) || null,
    region: text(row.region) || null,
    website: text(row.website) || null,
    phone: text(row.phone) || null,
    industryType: text(row.industry_type) || null,
    competitor: text(row.channel) || competitor,
  }));
}

function between(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  const start = bind(params, from);
  const end = bind(params, to);
  return `${column} >= ${start}::date AND ${column} <= ${end}::date`;
}

function bind(params: unknown[], value: unknown) {
  params.push(value);
  return `$${params.length}`;
}

function asRows(value: unknown) {
  return Array.isArray(value) ? (value as Record<string, unknown>[]) : [];
}

function first(value: unknown) {
  return asRows(value)[0] ?? {};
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
