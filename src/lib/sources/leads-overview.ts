import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import {
  directOrderPredicate,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedIndustrySql,
  resolvedIndustryType,
  warehouseAccountSql,
} from "@/lib/sources/direct-model";
import { dsdThroughPredicate } from "@/lib/sources/dsd-model";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { retailerRevenueOrderSql } from "@/lib/sources/account-status";
import {
  assortmentFit,
  catalogSlot,
  carriedSlotKeys,
  competitionRanks,
  isHighVolume,
  uniqueCatalogSlots,
  type CatalogSlot,
} from "@/lib/sources/leads-model";
import { NON_REVENUE_TAG_REGEX } from "@/lib/sources/revenue-classification";
import { SPINS_COMPETITOR_BRANDS } from "@/lib/sources/spins-model";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";
import { loadAccountStatusLookup, lookupAccountStatus, type AccountStatusId } from "@/lib/sources/account-status";
import { addDays, regionStates, type RegionKey, type ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export type LeadChannel = "KEHE" | "Direct" | "DSD";

export type LeadAccount = {
  name: string;
  companyName: string;
  contactName: string | null;
  lastShip: string | null;
  /** Primary sort/display revenue for this row (lifetime on channel for Past). */
  revenue: number;
  revenueChannel: number;
  revenueAllChannels: number;
  /** Period-scoped revenue when it differs from the sort column (Past rows). */
  revenueInPeriod: number | null;
  industry: string;
  accountStatus: AccountStatusId | null;
};

export type LeadCohort = { total: number; rows: LeadAccount[] };

export type ShipperAccount = {
  name: string;
  revenue: number;
  industry: string;
  coverage: string;
  accountStatus: AccountStatusId | null;
};

export type UpsellAccount = {
  name: string;
  revenue: number;
  industry: string;
  coverage: string;
  missing: string[];
  accountStatus: AccountStatusId | null;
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

export async function loadLeads(region: RegionKey, period: ResolvedPeriod, today: string): Promise<LeadsOverview> {
  if (!hasDatabase()) return { state: "no-database" };
  const sql = getSql();
  if (!sql) return { state: "no-database" };

  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    await seedCompetitors(sql, organizationId);
    const skuNames = await loadSkuDisplayMap(sql, organizationId);
    const [channels, competitors, statusLookup] = await Promise.all([
      Promise.all(CHANNELS.map((channel) => loadChannel(sql, organizationId, channel, region, period, today, skuNames))),
      listCompetitors(sql, organizationId),
      loadAccountStatusLookup(organizationId, today),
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
    return { state: "ready", atRisk, past, shippers, upsells, competitors };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function loadChannel(
  sql: Sql,
  organizationId: string,
  channel: LeadChannel,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const [atRisk, past, assortment] = await Promise.all([
    cohort(sql, organizationId, channel, region, period, today, "at-risk"),
    cohort(sql, organizationId, channel, region, period, today, "past"),
    assortmentLists(sql, organizationId, channel, region, period, today, skuNames),
  ]);
  return { atRisk, past, shippers: assortment.shippers, upsells: assortment.upsells };
}

async function cohort(
  sql: Sql,
  organizationId: string,
  channel: LeadChannel,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  kind: "at-risk" | "past",
) {
  const countParams: unknown[] = [organizationId];
  const countWhere = channelWhere(channel, region, countParams);
  const countWindow = healthWindow(kind, countParams, today);
  const listParams: unknown[] = [organizationId];
  const listWhere = channelWhere(channel, region, listParams);
  const current = between("o.ship_date", period.from, period.to, listParams);
  const allTag = bind(listParams, NON_REVENUE_TAG_REGEX);
  const listWindow = healthWindow(kind, listParams, today);
  const [countRow, rows] = await Promise.all([
    first(
      await sql.query(
        `WITH ${hubspotIndustryCte()},
         rolled AS (
           SELECT a.id, MAX(o.ship_date) AS last_ship
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${countWhere}
           GROUP BY a.id
         )
         SELECT COUNT(*)::int AS total FROM rolled WHERE ${countWindow}`,
        countParams,
      ),
    ),
    asRows(
      await sql.query(
        `WITH ${hubspotIndustryCte()},
         rolled AS (
           SELECT
             a.name,
             (
               SELECT c.full_name
               FROM hubspot_contacts c
               WHERE c.organization_id = $1
                 AND c.company_external_id = h.hubspot_external_id
               ORDER BY c.external_id
               LIMIT 1
             ) AS contact_name,
             MAX(o.ship_date) AS last_ship,
             COALESCE(SUM(o.revenue), 0) AS revenue_lifetime,
             COALESCE(SUM(o.revenue) FILTER (WHERE ${current}), 0) AS revenue_period,
             (
               SELECT COALESCE(SUM(rev.revenue), 0)
               FROM orders rev
               WHERE rev.organization_id = $1
                 AND rev.account_id = a.id
                 AND rev.ship_date IS NOT NULL
                 AND ${retailerRevenueOrderSql(allTag, "rev")}
             ) AS revenue_all,
             ${resolvedIndustrySql()} AS industry
           FROM orders o
           JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND o.ship_date IS NOT NULL
             AND ${listWhere}
           GROUP BY a.id, a.name, h.hubspot_external_id, ${resolvedIndustrySql()}
         )
         SELECT
           name,
           contact_name,
           last_ship::text AS last_ship,
           revenue_lifetime,
           revenue_period,
           revenue_all,
           industry
         FROM rolled
         WHERE ${listWindow}
         ORDER BY ${kind === "past" ? "revenue_lifetime" : "revenue_period"} DESC, name
         LIMIT ${COHORT_CAP}`,
        listParams,
      ),
    ),
  ]);
  return {
    total: num(countRow.total),
    rows: rows.map((row) => {
      const lifetime = num(row.revenue_lifetime);
      const inPeriod = num(row.revenue_period);
      const past = kind === "past";
      const companyName = text(row.name);
      const channelRevenue = past ? lifetime : inPeriod;
      return {
        name: companyName,
        companyName,
        contactName: text(row.contact_name) || null,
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
  today: string,
  skuNames: Awaited<ReturnType<typeof loadSkuDisplayMap>>,
) {
  const catalogParams: unknown[] = [organizationId];
  const catalogWhere = channelWhere(channel, region, catalogParams);
  const accountParams: unknown[] = [organizationId];
  const accountWhere = channelWhere(channel, region, accountParams);
  const current = between("o.ship_date", period.from, period.to, accountParams);
  const d90 = bind(accountParams, addDays(today, -90));
  const [catalogRows, accountRows] = await Promise.all([
    asRows(
      await sql.query(
        `WITH ${hubspotIndustryCte()}
         SELECT DISTINCT l.sku, COALESCE(l.product_type, '') AS title
         FROM order_lines l
         JOIN orders o ON o.id = l.order_id
         LEFT JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND l.sku IS NOT NULL
           AND btrim(l.sku) <> ''
           AND ${catalogWhere}`,
        catalogParams,
      ),
    ),
    asRows(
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
           GROUP BY a.id, a.name, ${resolvedIndustrySql()}
           HAVING MAX(o.ship_date) >= ${d90}::date
         ),
         carried AS (
           SELECT o.account_id, l.sku, COALESCE(l.product_type, '') AS title
           FROM orders o
           JOIN order_lines l ON l.order_id = o.id
           LEFT JOIN accounts a ON a.id = o.account_id
           ${hubspotIndustryJoin()}
           WHERE o.organization_id = $1
             AND l.sku IS NOT NULL
             AND btrim(l.sku) <> ''
             AND ${accountWhere}
         )
         SELECT active.name, active.revenue, active.industry,
                COALESCE(array_agg(DISTINCT carried.sku) FILTER (WHERE carried.sku IS NOT NULL), '{}') AS skus
         FROM active
         LEFT JOIN carried ON carried.account_id = active.id
         GROUP BY active.id, active.name, active.revenue, active.industry`,
        accountParams,
      ),
    ),
  ]);

  const catalog: CatalogSlot[] = [];
  const catalogBySku = new Map<string, CatalogSlot>();
  for (const row of catalogRows) {
    const sku = text(row.sku);
    const label = resolveSkuDisplayName(sku, text(row.title), skuNames);
    const slot = catalogSlot(sku, label);
    if (!slot) continue;
    catalog.push(slot);
    catalogBySku.set(sku, slot);
  }
  const slots = uniqueCatalogSlots(catalog);
  const accounts = accountRows.map((row) => ({
    name: text(row.name),
    revenue: num(row.revenue),
    industry: resolvedIndustryType(text(row.industry), null),
    carried: carriedSlotKeys(skuSet(row.skus), catalogBySku),
  }));
  const highVolume = highVolumeIds(accounts);
  const ranked = accounts
    .filter((account) => highVolume.has(account.name))
    .map((account) => ({ ...account, fit: assortmentFit(account.carried, slots) }))
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  const shipperRows = ranked
    .filter((account) => account.fit.carriesAny)
    .map((account) => ({
      name: account.name,
      revenue: account.revenue,
      industry: account.industry,
      coverage: account.fit.coverage,
      accountStatus: null,
    }));
  const upsellRows = ranked
    .filter((account) => account.fit.partial)
    .map((account) => ({
      name: account.name,
      revenue: account.revenue,
      industry: account.industry,
      coverage: account.fit.coverage,
      missing: account.fit.missing.slice(0, 8),
      accountStatus: null,
    }));
  return {
    shippers: { total: shipperRows.length, rows: shipperRows.slice(0, UPSELL_CAP) },
    upsells: { total: upsellRows.length, rows: upsellRows.slice(0, UPSELL_CAP) },
  };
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

function healthWindow(kind: "at-risk" | "past", params: unknown[], today: string) {
  const d150 = bind(params, addDays(today, -150));
  if (kind === "past") return `last_ship < ${d150}::date`;
  const d90 = bind(params, addDays(today, -90));
  return `last_ship < ${d90}::date AND last_ship >= ${d150}::date`;
}

function channelWhere(channel: LeadChannel, region: RegionKey, params: unknown[]) {
  const regionSql = accountRegion(region, params);
  if (channel === "KEHE") {
    return `${channelThroughPredicate("KEHE")} ${regionSql}`;
  }
  if (channel === "DSD") return `${dsdThroughPredicate()} ${regionSql}`;
  const tag = bind(params, NON_REVENUE_TAG_REGEX);
  return `o.source = 'shopify' AND ${directOrderPredicate(tag)} ${regionSql} ${warehouseAccountSql(region)}`;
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

function accountRegion(region: RegionKey, params: unknown[]) {
  const states = regionStates(region);
  if (!states) return "";
  const slots = states.map((state) => bind(params, state));
  return `AND upper(btrim(a.region)) IN (${slots.join(", ")})`;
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

function skuSet(value: unknown) {
  if (Array.isArray(value)) return new Set(value.map((item) => text(item)));
  if (typeof value === "string") {
    const trimmed = value.replace(/^\{|\}$/g, "");
    if (!trimmed) return new Set<string>();
    return new Set(trimmed.split(",").map((item) => item.replace(/^"|"$/g, "")));
  }
  return new Set<string>();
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
