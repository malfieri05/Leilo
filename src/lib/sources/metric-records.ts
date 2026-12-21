import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { customerTypeLabel, retailerRevenueOrderSql } from "@/lib/sources/account-status";
import { trackedTypeCase } from "@/lib/sources/channel-trends";
import {
  companyOrderingMethodSql,
  hubspotIndustryCte,
  hubspotIndustryJoin,
  resolvedCustomerSql,
  resolvedIndustrySql,
} from "@/lib/sources/direct-model";
import { dsdThroughPredicate, partnerFilterSql } from "@/lib/sources/dsd-model";
import { loadChannelPodLocations } from "@/lib/sources/channel-pods";
import { companyHrefs } from "@/lib/directory/company-links";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import {
  hubspotOverviewToSql,
  hubspotRetailerPaidSql,
  hubspotSalesToChannelSql,
} from "@/lib/sources/hubspot-sales-segment";
import { invoiceChannelWhere, type InvoiceChannel } from "@/lib/sources/invoice-channel";
import { industryBucket } from "@/lib/sources/kehe-model";
import { overviewLandedSql, shipStateRegionSql, storeRegionSql } from "@/lib/sources/landed-state";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";
import type { ChannelKey, RegionKey } from "@/lib/sources/sales-overview-model";
import type {
  CompanyRecord,
  MetricKey,
  MetricRecordsRequest,
  MetricRecordsResult,
  OrderRecord,
} from "@/lib/metric-records-model";

type Row = Record<string, unknown>;

const METHOD_CHANNEL: Record<string, InvoiceChannel> = {
  "method-direct": "Direct",
  "method-kehe": "KEHE",
  "method-dsd": "DSD",
  "method-unfi": "UNFI",
};

const TRACKED: Partial<Record<MetricKey, string>> = {
  key: "Key Customer",
  mature: "Mature Customer",
  new: "New Customer",
  "at-risk": "At Risk Customer",
};

export async function loadMetricRecords(request: MetricRecordsRequest): Promise<MetricRecordsResult> {
  if (!hasDatabase()) return { ok: false, message: "The database is not connected." };
  const sql = getSql();
  if (!sql) return { ok: false, message: "The database is not connected." };
  try {
    await ensureSchema();
    const organizationId = await leiloOrganizationId(sql);
    if (request.metric === "missing-industry") {
      const rows = await missingIndustry(sql, organizationId, request.today);
      return { ok: true, kind: "company", title: "Companies missing Industry Type", rows: await withCompanyHrefs(sql, organizationId, rows) };
    }
    if (request.metric === "can-pods" || request.metric === "mix-pods") {
      const title = request.metric === "can-pods" ? "Can PODs by location" : "Kava powder PODs by location";
      return { ok: true, kind: "location", title, rows: await loadChannelPodLocations(sql, organizationId, request) };
    }
    if (request.metric === "extract-pods" || request.metric === "flakes-pods") {
      const extract = request.metric === "extract-pods";
      const title = extract ? "Kava extract PODs by location" : "Kava flakes PODs by location";
      const rows = await loadChannelPodLocations(sql, organizationId, request, extract ? "extract" : "flakes");
      return { ok: true, kind: "location", title, rows };
    }
    if (isOrderMetric(request.metric)) {
      const rows = await orderRows(sql, organizationId, request);
      const hrefs = await companyHrefs(sql, organizationId, rows.map((row) => row.companyId));
      return {
        ok: true,
        kind: "order",
        title: orderTitle(request),
        rows: rows.map((row) => ({ ...row, companyHref: hrefs.get(row.companyId) })),
      };
    }
    if (request.metric === "active-distributors" || request.metric === "distributor-industry" || request.metric === "past-distributor") {
      const rows = await distributorRows(sql, organizationId, request);
      return { ok: true, kind: "company", title: distributorTitle(request), rows: await withCompanyHrefs(sql, organizationId, rows) };
    }
    const rows = await companyRows(sql, organizationId, request);
    return { ok: true, kind: "company", title: companyTitle(request), rows: await withCompanyHrefs(sql, organizationId, rows) };
  } catch (error) {
    return { ok: false, message: publicError(error) };
  }
}

/** Each company name opens its distributor page or its location page. */
async function withCompanyHrefs(sql: Sql, organizationId: string, rows: CompanyRecord[]) {
  const hrefs = await companyHrefs(sql, organizationId, rows.map((row) => row.id));
  return rows.map((row) => ({ ...row, href: hrefs.get(row.id) }));
}

function isOrderMetric(metric: MetricKey) {
  return (
    metric === "unclassified-orders" ||
    metric === "total-revenue" ||
    metric === "method-direct" ||
    metric === "method-kehe" ||
    metric === "method-dsd" ||
    metric === "method-unfi" ||
    metric === "channel-revenue" ||
    metric === "channel-through" ||
    metric === "industry-revenue" ||
    metric === "sku-revenue"
  );
}

function orderTitle(request: MetricRecordsRequest) {
  if (request.metric === "unclassified-orders") return "Unclassified orders";
  if (request.metric === "total-revenue") return "Total revenue";
  if (request.metric === "channel-through") return "Sales through";
  if (request.metric === "industry-revenue") return request.segment?.trim() || "Industry revenue";
  if (request.metric === "sku-revenue") return request.segment?.trim() || "SKU revenue";
  if (request.metric === "channel-revenue") return "Total revenue";
  const channel = METHOD_CHANNEL[request.metric];
  return channel ? `${channel} revenue` : "Orders";
}

function companyTitle(request: MetricRecordsRequest) {
  if (request.metric === "lifetime") return "Lifetime locations";
  if (request.metric === "total-customers") return "Total customer locations";
  if (request.metric === "past-customer") return "Past Customer";
  if (request.metric === "industry-accounts") return request.segment?.trim() || "Industry accounts";
  if (request.metric === "health-type") return request.segment?.trim() || "Customer type";
  const tracked = TRACKED[request.metric];
  return tracked ?? "Companies";
}

function distributorTitle(request: MetricRecordsRequest) {
  if (request.metric === "past-distributor") return "Past Distributor";
  if (request.metric === "distributor-industry") return request.segment?.trim() || "Distributors";
  return "Active distributors";
}

function dateWindow(column: string, from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `${column} >= $${params.length - 1}::date AND ${column} <= $${params.length}::date`;
}

function yearStart(today: string) {
  return `${today.slice(0, 4)}-01-01`;
}

function text(value: unknown) {
  if (typeof value === "string") return value;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (value == null) return "";
  return String(value);
}

function num(value: unknown) {
  const amount = Number(value ?? 0);
  return Number.isFinite(amount) ? amount : 0;
}

function rows(value: unknown) {
  return Array.isArray(value) ? (value as Row[]) : [];
}

function isoDate(value: unknown) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const raw = text(value);
  return raw.slice(0, 10);
}

async function missingIndustry(sql: Sql, organizationId: string, today: string): Promise<CompanyRecord[]> {
  const params: unknown[] = [organizationId, yearStart(today), today];
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT
         a.id::text AS id,
         a.name,
         '' AS industry_type,
         COALESCE(NULLIF(btrim(a.state_code), ''), NULLIF(btrim(a.region), ''), '') AS state,
         COALESCE(NULLIF(btrim(a.ordering_method), ''), '') AS channel,
         (
           SELECT MAX(o.ship_date)::text
           FROM orders o
           WHERE o.account_id = a.id AND o.organization_id = a.organization_id AND o.ship_date IS NOT NULL
         ) AS last_order,
         COALESCE((
           SELECT SUM(o.revenue)
           FROM orders o
           WHERE o.account_id = a.id
             AND o.organization_id = a.organization_id
             AND o.ship_date >= $2::date
             AND o.ship_date <= $3::date
         ), 0) AS ytd_revenue,
         COALESCE(NULLIF(btrim(a.owner_name), ''), '') AS owner,
         COALESCE(NULLIF(btrim(a.external_id), ''), NULLIF(btrim(h.hubspot_external_id), ''), '') AS hubspot_id
       FROM accounts a
       ${hubspotIndustryJoin()}
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND NULLIF(btrim(${resolvedIndustrySql()}), '') IS NULL
       ORDER BY a.name`,
      params,
    ),
  );
  return result.map(mapCompany);
}

type OrderScope = {
  params: unknown[];
  whereSql: string;
  amountSql: string;
  joinLines: boolean;
};

function methodUniverseWhere(region: RegionKey, params: unknown[]) {
  const channel = hubspotSalesToChannelSql();
  return `o.source = 'hubspot'
    AND COALESCE(o.revenue, 0) > 0
    AND ${channel} <> 'Other'
    ${shipStateRegionSql(region, params)}`;
}

function orderScope(request: MetricRecordsRequest, organizationId: string): OrderScope {
  const params: unknown[] = [organizationId];
  const region = request.region;
  if (request.metric === "unclassified-orders" || request.metric === "total-revenue" || METHOD_CHANNEL[request.metric]) {
    const channel = hubspotSalesToChannelSql();
    let whereSql = methodUniverseWhere(region, params);
    if (request.metric === "unclassified-orders") whereSql += ` AND ${channel} = 'Unclassified'`;
    if (METHOD_CHANNEL[request.metric]) whereSql += ` AND ${channel} = '${METHOD_CHANNEL[request.metric]}'`;
    whereSql += ` AND ${dateWindow("o.ship_date", request.from, request.to, params)}`;
    return { params, whereSql, amountSql: "COALESCE(o.revenue, 0)", joinLines: false };
  }
  if (request.metric === "channel-revenue") {
    const invoice = invoiceChannel(request.channel);
    if (invoice) {
      const whereSql = `${invoiceChannelWhere(invoice, region, params)} AND ${dateWindow("o.ship_date", request.from, request.to, params)}`;
      return { params, whereSql, amountSql: "COALESCE(o.revenue, 0)", joinLines: false };
    }
    const whereSql = `${methodUniverseWhere(region, params)} AND ${dateWindow("o.ship_date", request.from, request.to, params)}`;
    return { params, whereSql, amountSql: "COALESCE(o.revenue, 0)", joinLines: false };
  }
  if (request.metric === "channel-through") {
    const through = throughWhere(request, params);
    const whereSql = `o.organization_id = $1 AND ${through} AND ${dateWindow("o.ship_date", request.from, request.to, params)}`;
    return { params, whereSql, amountSql: "COALESCE(o.revenue, 0)", joinLines: false };
  }
  if (request.metric === "sku-revenue") {
    const segment = (request.segment ?? "").trim();
    params.push(segment);
    const segmentSlot = `$${params.length}`;
    const scope = skuScope(request, params);
    const revenueFilter = request.channel === "all" ? "AND l.revenue > 0" : "";
    const whereSql = `${scope}
      AND ${dateWindow("o.ship_date", request.from, request.to, params)}
      ${revenueFilter}
      AND ${skuMatchSql(request, segment, segmentSlot)}`;
    return { params, whereSql, amountSql: skuAmountSql(request.channel), joinLines: true };
  }
  const industry = industryScope(request, params);
  const segment = industrySegment(request);
  params.push(segment);
  const whereSql = `${industry.whereSql}
    AND ${dateWindow("o.ship_date", request.from, request.to, params)}
    AND ${industry.matchSql} = $${params.length}`;
  return { params, whereSql, amountSql: "COALESCE(o.revenue, 0)", joinLines: false };
}

function invoiceChannel(channel: ChannelKey): InvoiceChannel | null {
  if (channel === "direct") return "Direct";
  if (channel === "kehe") return "KEHE";
  if (channel === "dsd") return "DSD";
  if (channel === "unfi") return "UNFI";
  return null;
}

function throughWhere(request: MetricRecordsRequest, params: unknown[]) {
  if (request.channel === "direct") {
    return `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(request.region, params)}`;
  }
  if (request.channel === "dsd") {
    return `${dsdThroughPredicate()} ${storeRegionSql(request.region, params)} ${partnerFilterSql(request.partner, params)}`;
  }
  if (request.channel === "kehe") return `${channelThroughPredicate("KEHE")} ${storeRegionSql(request.region, params)}`;
  if (request.channel === "unfi") return `${channelThroughPredicate("UNFI")} ${storeRegionSql(request.region, params)}`;
  return `o.source = 'hubspot'`;
}

function skuMatchSql(request: MetricRecordsRequest, segment: string, segmentSlot: string) {
  if (request.channel === "all") {
    if (segment === "No SKU") {
      return `COALESCE(NULLIF(btrim(l.sku), ''), NULLIF(btrim(l.product_type), ''), 'No SKU') = ${segmentSlot}`;
    }
    return `(COALESCE(NULLIF(btrim(l.sku), ''), '') = ${segmentSlot} OR (COALESCE(NULLIF(btrim(l.sku), ''), '') = '' AND COALESCE(NULLIF(btrim(l.product_type), ''), '') = ${segmentSlot}))`;
  }
  return `COALESCE(NULLIF(btrim(l.sku), ''), 'No SKU') = ${segmentSlot}`;
}

function skuAmountSql(channel: ChannelKey) {
  if (channel === "kehe" || channel === "unfi") return "COALESCE(SUM(COALESCE(l.revenue, o.revenue, 0)), 0)";
  if (channel === "all") return "COALESCE(SUM(l.revenue), 0)";
  return "COALESCE(SUM(COALESCE(l.revenue, 0)), 0)";
}

function skuScope(request: MetricRecordsRequest, params: unknown[]) {
  if (request.channel === "all") {
    const scope =
      request.region === "nationwide" ? `AND ${hubspotOverviewToSql("o")}` : overviewLandedSql(request.region, params);
    return `o.organization_id = $1 ${scope}`;
  }
  if (request.channel === "direct") {
    return `o.organization_id = $1 AND o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(request.region, params)}`;
  }
  return `o.organization_id = $1 AND ${throughWhere(request, params)}`;
}

function industrySegment(request: MetricRecordsRequest) {
  const raw = (request.segment ?? "").trim();
  if (!raw || raw === "Needs a type") return "";
  return raw;
}

function industryScope(request: MetricRecordsRequest, params: unknown[]) {
  if (request.channel === "all") {
    const scope =
      request.region === "nationwide" ? `AND ${hubspotRetailerPaidSql("o")}` : overviewLandedSql(request.region, params);
    return {
      whereSql: `o.organization_id = $1 ${scope} AND o.ship_date IS NOT NULL`,
      matchSql: `COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '')`,
      joinHubspot: true,
      joinNameHubspot: false,
    };
  }
  if (request.channel === "direct") {
    return {
      whereSql: `o.organization_id = $1 AND o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(request.region, params)}`,
      matchSql: `COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '')`,
      joinHubspot: true,
      joinNameHubspot: false,
    };
  }
  if (request.channel === "dsd") {
    return {
      whereSql: `o.organization_id = $1 AND ${dsdThroughPredicate()} ${storeRegionSql(request.region, params)} ${partnerFilterSql(request.partner, params)}`,
      matchSql: `COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '')`,
      joinHubspot: true,
      joinNameHubspot: false,
    };
  }
  return {
    whereSql: `o.organization_id = $1 AND ${throughWhere(request, params)}`,
    matchSql: `COALESCE(NULLIF(btrim(COALESCE(a.industry_type, named.industry_type)), ''), '')`,
    joinHubspot: false,
    joinNameHubspot: true,
  };
}

async function orderRows(sql: Sql, organizationId: string, request: MetricRecordsRequest): Promise<OrderRecord[]> {
  const scope = orderScope(request, organizationId);
  const channelSql = hubspotSalesToChannelSql();
  const industryJoin =
    request.metric === "industry-revenue" && (request.channel === "kehe" || request.channel === "unfi")
      ? `LEFT JOIN accounts named
         ON named.organization_id = a.organization_id
        AND named.source = 'hubspot'
        AND lower(btrim(named.name)) = lower(btrim(a.name))`
      : hubspotIndustryJoin();
  const query = scope.joinLines
    ? `SELECT
         o.id::text AS id,
         COALESCE(NULLIF(split_part(COALESCE(o.tags, ''), ' | ', 1), ''), o.external_id, '') AS order_number,
         COALESCE(a.name, '') AS company,
         o.account_id::text AS company_id,
         o.ship_date::text AS ship_date,
         ${scope.amountSql} AS amount,
         ${channelSql} AS channel,
         o.external_id AS external_id
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       LEFT JOIN accounts a ON a.id = o.account_id
       WHERE ${scope.whereSql}
       GROUP BY o.id, o.tags, o.external_id, a.name, o.account_id, o.ship_date, o.revenue, a.industry_type, a.name, o.direction, o.ordering_method
       ORDER BY o.ship_date DESC NULLS LAST, o.id`
    : `WITH ${hubspotIndustryCte()}
       SELECT
         o.id::text AS id,
         COALESCE(NULLIF(split_part(COALESCE(o.tags, ''), ' | ', 1), ''), o.external_id, '') AS order_number,
         COALESCE(a.name, '') AS company,
         o.account_id::text AS company_id,
         o.ship_date::text AS ship_date,
         ${scope.amountSql} AS amount,
         ${channelSql} AS channel,
         o.external_id AS external_id
       FROM orders o
       LEFT JOIN accounts a ON a.id = o.account_id
       ${industryJoin}
       WHERE o.organization_id = $1
         AND ${scope.whereSql}
       ORDER BY o.ship_date DESC NULLS LAST, o.id`;
  const result = rows(await sql.query(query, scope.params));
  const hubspotIds = await hubspotOrderIds(sql, organizationId, result);
  return result.map((row) => {
    const orderNumber = text(row.order_number);
    const externalId = text(row.external_id);
    return {
      kind: "order" as const,
      id: text(row.id),
      orderNumber,
      company: text(row.company),
      companyId: text(row.company_id),
      date: isoDate(row.ship_date),
      amount: num(row.amount),
      channel: text(row.channel),
      hubspotId: hubspotIds.get(externalId) || hubspotIds.get(orderNumber) || "",
    };
  });
}

async function hubspotOrderIds(sql: Sql, organizationId: string, orderRows: Row[]) {
  const ids = new Map<string, string>();
  const externalIds = [...new Set(orderRows.map((row) => text(row.external_id)).filter(Boolean))];
  const orderNames = [...new Set(orderRows.map((row) => text(row.order_number)).filter(Boolean))];
  if (externalIds.length === 0 && orderNames.length === 0) return ids;
  // HubSpot orders keep their record id and order name from the last sync (orders.hubspot_object_id).
  const found = rows(
    await sql.query(
      `SELECT hubspot_object_id, external_id AS ext, COALESCE(hubspot_order_name, '') AS order_name
       FROM orders
       WHERE organization_id = $1
         AND source = 'hubspot'
         AND hubspot_object_id IS NOT NULL
         AND (
           external_id = ANY($2::text[])
           OR hubspot_object_id = ANY($2::text[])
           OR hubspot_order_name = ANY($3::text[])
         )
       ORDER BY updated_at`,
      [organizationId, externalIds, orderNames],
    ),
  );
  for (const row of found) {
    const hubspotId = text(row.hubspot_object_id);
    if (!hubspotId) continue;
    const ext = text(row.ext);
    const orderName = text(row.order_name);
    if (ext) ids.set(ext, hubspotId);
    if (orderName && !ids.has(orderName)) ids.set(orderName, hubspotId);
    ids.set(hubspotId, hubspotId);
  }
  return ids;
}

type HealthScope = { params: unknown[]; whereSql: string };

function lifetimeScope(request: MetricRecordsRequest, organizationId: string): HealthScope {
  const params: unknown[] = [organizationId];
  if (request.channel === "direct") {
    return {
      params,
      whereSql: `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(request.region, params)}`,
    };
  }
  if (request.channel === "kehe") {
    return { params, whereSql: `${channelThroughPredicate("KEHE")} ${storeRegionSql(request.region, params)}` };
  }
  if (request.channel === "unfi") {
    return { params, whereSql: `${channelThroughPredicate("UNFI")} ${storeRegionSql(request.region, params)}` };
  }
  if (request.channel === "dsd") {
    return {
      params,
      whereSql: `${dsdThroughPredicate()} ${storeRegionSql(request.region, params)} ${partnerFilterSql(request.partner, params)}`,
    };
  }
  const region = overviewLandedSql(request.region, params);
  return {
    params,
    whereSql: `${retailerRevenueOrderSql()} ${region} ${excludeDistributorAccountSql("a.name")}`,
  };
}

function typeScope(request: MetricRecordsRequest, organizationId: string): HealthScope {
  if (request.channel === "all") return lifetimeScope(request, organizationId);
  const method = request.channel === "direct" ? "Direct" : request.channel === "kehe" ? "KEHE" : request.channel === "dsd" ? "DSD" : "UNFI";
  const params: unknown[] = [organizationId, method];
  const regionSql = storeRegionSql(request.region, params);
  const orderSql =
    method === "Direct"
      ? `o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct'`
      : channelThroughPredicate(method);
  return {
    params,
    whereSql: `${orderSql} AND ${companyOrderingMethodSql("$2")} ${regionSql}`,
  };
}

async function companyRows(sql: Sql, organizationId: string, request: MetricRecordsRequest): Promise<CompanyRecord[]> {
  if (request.metric === "industry-accounts") return industryCompanies(sql, organizationId, request);
  const useTypes = request.metric !== "lifetime";
  const scope = useTypes ? typeScope(request, organizationId) : lifetimeScope(request, organizationId);
  const asOf = request.to ?? request.today;
  const params = [...scope.params, asOf, yearStart(request.today), request.today];
  const asOfSlot = `$${scope.params.length + 1}`;
  const ytdFrom = `$${scope.params.length + 2}`;
  const ytdTo = `$${scope.params.length + 3}`;
  const tracked = trackedTypeCase("rolled.order_count", "rolled.last_ship", asOfSlot);
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       rolled AS (
         SELECT
           a.id,
           a.name,
           COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry_type,
           COALESCE(NULLIF(btrim(a.state_code), ''), NULLIF(btrim(a.region), ''), '') AS state,
           COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type,
           COUNT(*) FILTER (WHERE o.ship_date <= ${asOfSlot}::date)::int AS order_count,
           MAX(o.ship_date) FILTER (WHERE o.ship_date <= ${asOfSlot}::date) AS last_ship,
           MAX(o.ship_date)::text AS last_order,
           COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= ${ytdFrom}::date AND o.ship_date <= ${ytdTo}::date), 0) AS ytd_revenue,
           COALESCE(NULLIF(btrim(a.owner_name), ''), '') AS owner,
           COALESCE(NULLIF(btrim(CASE WHEN a.source = 'hubspot' THEN a.external_id END), ''), NULLIF(btrim(h.hubspot_external_id), ''), '') AS hubspot_id,
           string_agg(DISTINCT ${hubspotSalesToChannelSql()}, ', ') AS channel
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         ${hubspotIndustryJoin()}
         WHERE o.organization_id = $1
           AND o.ship_date IS NOT NULL
           AND ${scope.whereSql}
         GROUP BY a.id, a.name, a.state_code, a.region, a.owner_name, a.source, a.external_id, a.industry_type, a.customer_type, a.ordering_method, h.industry_type, h.customer_type, h.hubspot_external_id
       )
       SELECT rolled.*, ${tracked} AS tracked
       FROM rolled
       ORDER BY rolled.name`,
      params,
    ),
  );
  return result.filter((row) => matchesHealth(request, row)).map(mapCompany);
}

function matchesHealth(request: MetricRecordsRequest, row: Row) {
  if (request.metric === "lifetime") return true;
  const tracked = text(row.tracked);
  if (request.metric === "total-customers") return tracked !== "";
  const wanted = TRACKED[request.metric];
  if (wanted) return tracked === wanted;
  // Same rule as the tile: a location already Key, Mature, New, or At Risk is not also counted as Past.
  if (request.metric === "past-customer") return customerTypeLabel(text(row.customer_type)) === "Past Customer" && tracked === "";
  if (request.metric === "health-type") {
    const segment = (request.segment ?? "").trim();
    return customerTypeLabel(text(row.customer_type)) === segment || text(row.customer_type) === segment;
  }
  return false;
}

async function industryCompanies(sql: Sql, organizationId: string, request: MetricRecordsRequest): Promise<CompanyRecord[]> {
  const params: unknown[] = [organizationId];
  const industry = industryScope(request, params);
  const segment = industrySegment(request);
  params.push(segment);
  const segmentSlot = `$${params.length}`;
  params.push(yearStart(request.today), request.today);
  const ytdFrom = `$${params.length - 1}`;
  const ytdTo = `$${params.length}`;
  const hubspotJoin = industry.joinNameHubspot
    ? `LEFT JOIN accounts named
         ON named.organization_id = a.organization_id
        AND named.source = 'hubspot'
        AND lower(btrim(named.name)) = lower(btrim(a.name))`
    : hubspotIndustryJoin();
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT
         a.id::text AS id,
         a.name,
         ${industry.matchSql} AS industry_type,
         COALESCE(NULLIF(btrim(a.state_code), ''), NULLIF(btrim(a.region), ''), '') AS state,
         string_agg(DISTINCT ${hubspotSalesToChannelSql()}, ', ') AS channel,
         MAX(o.ship_date)::text AS last_order,
         COALESCE(SUM(o.revenue) FILTER (WHERE o.ship_date >= ${ytdFrom}::date AND o.ship_date <= ${ytdTo}::date), 0) AS ytd_revenue,
         COALESCE(NULLIF(btrim(a.owner_name), ''), '') AS owner,
         COALESCE(NULLIF(btrim(CASE WHEN a.source = 'hubspot' THEN a.external_id END), ''), '') AS hubspot_id
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${hubspotJoin}
       WHERE ${industry.whereSql}
         AND ${dateWindow("o.ship_date", request.from, request.to, params)}
         AND ${industry.matchSql} = ${segmentSlot}
       GROUP BY a.id, a.name, a.state_code, a.region, a.owner_name, a.source, a.external_id, a.industry_type
         ${industry.joinNameHubspot ? ", named.industry_type" : ", h.industry_type, h.hubspot_external_id"}
       ORDER BY a.name`,
      params,
    ),
  );
  return result.map((row) => {
    const mapped = mapCompany(row);
    if (request.channel === "kehe" || request.channel === "unfi") {
      mapped.industryType = industryBucket(mapped.industryType);
    }
    return mapped;
  });
}

async function distributorRows(sql: Sql, organizationId: string, request: MetricRecordsRequest): Promise<CompanyRecord[]> {
  const params: unknown[] = [organizationId, yearStart(request.today), request.today];
  const result = rows(
    await sql.query(
      `WITH ${hubspotIndustryCte()},
       companies AS (
         SELECT DISTINCT ON (lower(btrim(a.name)))
           a.id::text AS id,
           a.name,
           COALESCE(NULLIF(btrim(${resolvedIndustrySql()}), ''), '') AS industry_type,
           COALESCE(NULLIF(btrim(a.state_code), ''), NULLIF(btrim(a.region), ''), '') AS state,
           COALESCE(NULLIF(btrim(${resolvedCustomerSql()}), ''), '') AS customer_type,
           COALESCE(NULLIF(btrim(a.ordering_method), ''), '') AS channel,
           COALESCE(NULLIF(btrim(a.owner_name), ''), '') AS owner,
           COALESCE(NULLIF(btrim(a.external_id), ''), NULLIF(btrim(h.hubspot_external_id), ''), '') AS hubspot_id,
           (
             SELECT MAX(o.ship_date)::text
             FROM orders o
             WHERE o.account_id = a.id AND o.ship_date IS NOT NULL
           ) AS last_order,
           COALESCE((
             SELECT SUM(o.revenue)
             FROM orders o
             WHERE o.account_id = a.id
               AND o.ship_date >= $2::date
               AND o.ship_date <= $3::date
           ), 0) AS ytd_revenue
         FROM accounts a
         ${hubspotIndustryJoin()}
         WHERE a.organization_id = $1
           AND a.source = 'hubspot'
         ORDER BY lower(btrim(a.name)), a.updated_at DESC NULLS LAST
       )
       SELECT * FROM companies
       ORDER BY name`,
      params,
    ),
  );
  return result
    .filter((row) => {
      const type = text(row.customer_type);
      if (request.metric === "past-distributor") return /past\s*distributor/i.test(type);
      if (!/active\s*distributor/i.test(type)) return false;
      if (request.metric === "distributor-industry") return text(row.industry_type).trim() === (request.segment ?? "").trim();
      return true;
    })
    .map(mapCompany);
}

function mapCompany(row: Row): CompanyRecord {
  return {
    kind: "company",
    id: text(row.id),
    name: text(row.name) || "Unnamed account",
    industryType: text(row.industry_type),
    state: text(row.state),
    channel: text(row.channel),
    lastOrderDate: isoDate(row.last_order),
    ytdRevenue: num(row.ytd_revenue),
    owner: text(row.owner),
    hubspotId: text(row.hubspot_id),
  };
}
