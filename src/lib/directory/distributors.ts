import { DSD_PARTNER_CONFIG, dsdPartnerForCompanyId } from "@/config/dsd-partners";
import type { Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, round1, str, withDirectoryDb } from "@/lib/directory/db-access";
import { loadCompanySkus, loadContacts } from "@/lib/directory/extras";
import { isUuid } from "@/lib/directory/params";
import { statusFromKey } from "@/lib/directory/rows";
import { buildCtes, hubspotTypeSql, industrySql, windowSql } from "@/lib/directory/sql";
import {
  type DirectoryScope,
  type DistributorDetail,
  type DistributorFilters,
  type DistributorKind,
  type DistributorListPage,
  type DistributorRow,
  type DistributorStatus,
  type Loaded,
  type ServedRetailerRow,
  type SkuRow,
} from "@/lib/directory/types";
import { parseDistributorTerritory } from "@/lib/dsd/territory-states";
import { hubspotCompanyRecordUrl } from "@/lib/hubspot-record-url";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import {
  HUBSPOT_DSD_INDUSTRIES,
  isHubSpotKeheCompany,
  isHubSpotUnfiCompany,
} from "@/lib/sources/hubspot-sales-segment";
import { keheFillOrderSql } from "@/lib/sources/kehe-fill";
import { storeRegionSql } from "@/lib/sources/landed-state";
import { addDays } from "@/lib/sources/sales-overview-model";
import { loadSkuDisplayMap, resolveSkuDisplayName } from "@/lib/sources/sku-display";

/**
 * Distributor = a HubSpot company whose Type is Active, Past, or Prospect Distributor.
 * Sales TO = paid orders placed by that company (direction "to").
 * Sales THROUGH = retailer orders on its channel: `orders.partner` for DSD partners, or the KEHE / UNFI channel.
 * Each DSD order carries its configured partner (`orders.dsd_partner_key`), resolved from the order's `dsd_partner`
 * label or `hs_source_store`. `src/config/dsd-partners.ts` maps that partner to the distributor's HubSpot company ID.
 * Distributors are never matched by name text.
 */

type Input = { scope: DirectoryScope; filters: DistributorFilters };

const DSD_INDUSTRY_KEYS = new Set(HUBSPOT_DSD_INDUSTRIES.map((value) => value.toLowerCase()));

export function distributorStatusFromType(type: string | null | undefined): DistributorStatus | null {
  const key = (type ?? "").trim().toLowerCase();
  if (key === "active distributor") return "active";
  if (key === "past distributor") return "past";
  if (key === "prospect distributor") return "prospect";
  return null;
}

export function distributorKind(name: string, industry: string | null): DistributorKind {
  if (isHubSpotKeheCompany(name)) return "kehe";
  if (isHubSpotUnfiCompany(name)) return "unfi";
  if (industry && DSD_INDUSTRY_KEYS.has(industry.trim().toLowerCase())) return "dsd";
  return "other";
}

const STATUS_RANK: Record<DistributorStatus, number> = { active: 0, past: 1, prospect: 2 };

export function getDistributors({ scope, filters }: Input): Promise<Loaded<DistributorListPage>> {
  return withDirectoryDb(async (sql, organizationId) => {
    const all = await loadDistributors(sql, organizationId, scope);
    return { state: "ready", data: pageDistributors(all, scope, filters) };
  });
}

export function getDistributor(id: string, scope: DirectoryScope): Promise<Loaded<DistributorDetail>> {
  if (!isUuid(id)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<DistributorDetail>(async (sql, organizationId) => {
    const all = await loadDistributors(sql, organizationId, scope);
    const distributor = all.rows.find((row) => row.id === id);
    if (!distributor) return { state: "not-found" };
    return { state: "ready", data: await loadDetail(sql, organizationId, scope, distributor, all.meta.get(id)!) };
  });
}

type Meta = {
  /** Every HubSpot company id that shares this distributor's name. */
  ids: string[];
  territory: string | null;
  lat: number | null;
  lng: number | null;
  geocoded: boolean;
};

function mergeInvoices(parts: (Invoices | undefined)[]): Invoices {
  const present = parts.filter((part): part is Invoices => Boolean(part));
  return {
    salesTo: present.reduce((total, part) => total + part.salesTo, 0),
    priorSalesTo: present.reduce((total, part) => total + part.priorSalesTo, 0),
    firstOrder: present.map((part) => part.firstOrder).filter(Boolean).sort().at(0) ?? null,
    lastOrder: present.map((part) => part.lastOrder).filter(Boolean).sort().at(-1) ?? null,
  };
}

type Loadedrows = { rows: DistributorRow[]; meta: Map<string, Meta> };

async function loadDistributors(sql: Sql, organizationId: string, scope: DirectoryScope): Promise<Loadedrows> {
  const companies = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name, a.external_id AS hubspot_id, a.address,
              NULLIF(a.state_code, '') AS state, NULLIF(btrim(a.owner_name), '') AS owner,
              ${industrySql("h", "a")} AS industry,
              ${hubspotTypeSql("h", "a")} AS hubspot_type,
              NULLIF(btrim(a.distributor_territory), '') AS territory,
              a.lat, a.lng, a.geocode_query, a.updated_at::text AS updated
       FROM accounts a
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND lower(btrim(COALESCE(${hubspotTypeSql("h", "a")}, ''))) IN ('active distributor', 'past distributor', 'prospect distributor')`,
      [organizationId],
    ),
  );
  const ids = companies.map((row) => str(row.id));
  if (!ids.length) return { rows: [], meta: new Map() };

  const [through, invoicesById, skuRows] = await Promise.all([
    loadThroughStats(sql, organizationId, scope),
    loadSalesTo(sql, organizationId, scope, ids),
    loadSkuRows(sql, organizationId, scope, ids),
  ]);

  // One distributor per company name, as the dashboard's Active Distributor card counts them. HubSpot has several
  // companies with the same name; the one with the most invoices (then the latest edit) represents the name, and the
  // invoices of every same-name company roll into it.
  const byName = new Map<string, Record<string, unknown>[]>();
  const nameByHubspotId = new Map(companies.map((row) => [str(row.hubspot_id), str(row.name).trim().toLowerCase()]));
  for (const row of companies) {
    // A configured child record (SMNR under INFD) rolls into its parent's row.
    const configured = dsdPartnerForCompanyId(str(row.hubspot_id));
    const parentName =
      configured && configured.companyId !== str(row.hubspot_id) ? nameByHubspotId.get(configured.companyId) : null;
    const key = parentName ?? str(row.name).trim().toLowerCase();
    byName.set(key, [...(byName.get(key) ?? []), row]);
  }
  const groupIds = new Map<string, string[]>();
  const salesTo = new Map<string, Invoices>();
  const picked: Record<string, unknown>[] = [];
  for (const group of byName.values()) {
    const best = [...group].sort(
      (a, b) =>
        (invoicesById.get(str(b.id))?.salesTo ?? 0) - (invoicesById.get(str(a.id))?.salesTo ?? 0) ||
        str(b.updated).localeCompare(str(a.updated)) ||
        str(a.id).localeCompare(str(b.id)),
    )[0]!;
    const id = str(best.id);
    picked.push(best);
    groupIds.set(id, group.map((row) => str(row.id)));
    salesTo.set(id, mergeInvoices(group.map((row) => invoicesById.get(str(row.id)))));
  }

  const drafts = picked.map((row) => {
    const name = str(row.name);
    const industry = blank(row.industry);
    const status = distributorStatusFromType(blank(row.hubspot_type)) ?? "prospect";
    return { row, name, industry, status, kind: distributorKind(name, industry) };
  });

  // Match order keys to distributor companies. One company owns each key: the best status, then the most invoices.
  const owner = new Map<string, string>();
  const ranked = [...drafts].sort(
    (a, b) =>
      STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
      (salesTo.get(str(b.row.id))?.salesTo ?? 0) - (salesTo.get(str(a.row.id))?.salesTo ?? 0) ||
      a.name.localeCompare(b.name),
  );
  // DSD partners are matched by HubSpot company ID through src/config/dsd-partners.ts, never by name text.
  const hubspotIdOf = new Map(companies.map((row) => [str(row.id), str(row.hubspot_id)]));
  const keysFor = new Map<string, string[]>();
  for (const draft of ranked) {
    const id = str(draft.row.id);
    const keys: string[] = [];
    if (draft.kind === "kehe" && through.has("kehe") && !owner.has("kehe")) {
      owner.set("kehe", id);
      keys.push("kehe");
    } else if (draft.kind === "unfi" && through.has("unfi") && !owner.has("unfi")) {
      owner.set("unfi", id);
      keys.push("unfi");
    } else if (draft.kind !== "kehe" && draft.kind !== "unfi") {
      const members = (groupIds.get(id) ?? [id]).map((member) => hubspotIdOf.get(member) ?? "");
      const partner = DSD_PARTNER_CONFIG.find((entry) => members.includes(entry.companyId));
      const key = partner ? `dsd:${partner.slug}` : null;
      if (partner && key && through.has(key) && !owner.has(key)) {
        owner.set(key, id);
        keys.push(key);
      }
    }
    keysFor.set(id, keys);
  }

  const skuByOwner = skuSetsByDistributor(skuRows, keysFor, groupIds);
  const fills = await loadKeheFill(sql, organizationId, scope);
  const meta = new Map<string, Meta>();
  const rows = drafts.map((draft): DistributorRow => {
    const id = str(draft.row.id);
    const keys = keysFor.get(id) ?? [];
    const flows = keys.map((key) => through.get(key)).filter((flow): flow is NonNullable<typeof flow> => Boolean(flow));
    const sum = (pick: (flow: (typeof flows)[number]) => number) => flows.reduce((total, flow) => total + pick(flow), 0);
    const invoices = salesTo.get(id);
    const territory = blank(draft.row.territory);
    const parsed = parseDistributorTerritory(territory);
    const state = blank(draft.row.state);
    const hubspotId = blank(draft.row.hubspot_id);
    const lastThrough = flows.map((flow) => flow.lastOrder).filter(Boolean).sort().at(-1) ?? null;
    meta.set(id, {
      ids: groupIds.get(id) ?? [id],
      territory,
      lat: finite(draft.row.lat),
      lng: finite(draft.row.lng),
      geocoded: Boolean(blank(draft.row.geocode_query)),
    });
    return {
      id,
      name: draft.name,
      hubspotId,
      hubspotUrl: hubspotCompanyRecordUrl(hubspotId),
      kind: draft.kind,
      status: draft.status,
      industryType: draft.industry,
      hubspotType: blank(draft.row.hubspot_type),
      owner: blank(draft.row.owner),
      territory,
      states: parsed.states.length ? parsed.states : state ? [state] : [],
      address: blank(draft.row.address),
      throughKey: keys[0] ?? null,
      throughKeys: keys,
      firstOrderDate: invoices?.firstOrder ?? null,
      hasThroughData: keys.length > 0,
      lastOrder: [lastThrough, invoices?.lastOrder ?? null].filter(Boolean).sort().at(-1) ?? null,
      salesTo: invoices?.salesTo ?? 0,
      priorSalesTo: invoices?.priorSalesTo ?? 0,
      salesThrough: sum((flow) => flow.revenue),
      priorSalesThrough: sum((flow) => flow.prior),
      // Accounts and locations are distinct counts per key. Keys of one distributor do not overlap on a store
      // except when a store buys the same partner under two spellings, so the sum is an upper bound.
      accountsServed: sum((flow) => flow.accounts),
      locationsServed: sum((flow) => flow.locations),
      skusCarried: skuByOwner.get(id)?.size ?? 0,
      fillRatePct: keys.includes("kehe") ? fills : null,
    };
  });
  return { rows, meta };
}

type ThroughFlow = {
  revenue: number;
  prior: number;
  locations: number;
  accounts: number;
  lastOrder: string | null;
};

async function loadThroughStats(sql: Sql, organizationId: string, scope: DirectoryScope) {
  const ctes = buildCtes({ organizationId, scope });
  const cur = windowSql("p.ship_date", scope.from, scope.to, ctes.bind);
  const prior =
    scope.compareFrom && scope.compareTo
      ? windowSql("p.ship_date", scope.compareFrom, scope.compareTo, ctes.bind)
      : "FALSE";
  const rows = asRows(
    await sql.query(
      `${ctes.text}
       SELECT CASE WHEN p.channel = 'DSD' THEN 'dsd:' || p.partner ELSE lower(p.channel) END AS key,
              COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS revenue,
              COALESCE(SUM(p.revenue) FILTER (WHERE ${prior}), 0) AS prior,
              COUNT(DISTINCT p.loc_id) FILTER (WHERE ${cur})::int AS locations,
              COUNT(DISTINCT p.root_id) FILTER (WHERE ${cur})::int AS accounts,
              (MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${ctes.asOfSlot}::date))::text AS last_order
       FROM paid p
       WHERE p.channel <> 'Direct'
       GROUP BY 1`,
      ctes.params,
    ),
  );
  const map = new Map<string, ThroughFlow>();
  for (const row of rows) {
    map.set(str(row.key), {
      revenue: num(row.revenue),
      prior: num(row.prior),
      locations: num(row.locations),
      accounts: num(row.accounts),
      lastOrder: dateOnly(row.last_order),
    });
  }
  return map;
}

type Invoices = { salesTo: number; priorSalesTo: number; firstOrder: string | null; lastOrder: string | null };

async function loadSalesTo(sql: Sql, organizationId: string, scope: DirectoryScope, ids: string[]) {
  const params: unknown[] = [organizationId, ids, scope.asOf];
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const cur = windowSql("o.ship_date", scope.from, scope.to, bind);
  const prior =
    scope.compareFrom && scope.compareTo ? windowSql("o.ship_date", scope.compareFrom, scope.compareTo, bind) : "FALSE";
  const rows = asRows(
    await sql.query(
      `SELECT o.account_id::text AS id,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${cur}), 0) AS sales_to,
              COALESCE(SUM(o.revenue) FILTER (WHERE ${prior}), 0) AS prior_sales_to,
              MIN(o.ship_date)::text AS first_order,
              (MAX(o.ship_date) FILTER (WHERE o.ship_date <= $3::date))::text AS last_order
       FROM orders o
       WHERE o.organization_id = $1
         AND o.source = 'hubspot'
         AND o.direction = 'to'
         AND o.ordering_method IN ('KEHE', 'UNFI', 'DSD')
         AND COALESCE(o.revenue, 0) > 0
         AND o.ship_date IS NOT NULL
         AND o.account_id = ANY($2::uuid[])
       GROUP BY 1`,
      params,
    ),
  );
  const map = new Map<string, Invoices>();
  for (const row of rows) {
    map.set(str(row.id), {
      salesTo: num(row.sales_to),
      priorSalesTo: num(row.prior_sales_to),
      firstOrder: dateOnly(row.first_order),
      lastOrder: dateOnly(row.last_order),
    });
  }
  return map;
}

type SkuLine = { owner: string; via: "through" | "to"; sku: string; title: string; periodRevenue: number; last: string | null };

/** Distinct SKUs per order key (through) and per distributor company (to) over the last 12 months. */
async function loadSkuRows(sql: Sql, organizationId: string, scope: DirectoryScope, ids: string[]): Promise<SkuLine[]> {
  const ctes = buildCtes({ organizationId, scope });
  const t12 = ctes.bind(addDays(scope.asOf, -365));
  const cur = windowSql("p.ship_date", scope.from, scope.to, ctes.bind);
  const through = asRows(
    await sql.query(
      `${ctes.text}
       SELECT CASE WHEN p.channel = 'DSD' THEN 'dsd:' || p.partner ELSE lower(p.channel) END AS owner,
              NULLIF(btrim(l.sku), '') AS sku,
              MAX(NULLIF(btrim(l.product_type), '')) AS title,
              COALESCE(SUM(l.revenue) FILTER (WHERE ${cur}), 0) AS period_revenue,
              MAX(p.ship_date)::text AS last
       FROM paid p
       JOIN order_lines l ON l.order_id = p.order_id
       WHERE p.channel <> 'Direct'
         AND p.ship_date > ${t12}::date AND p.ship_date <= ${ctes.asOfSlot}::date
         AND COALESCE(l.revenue, 0) > 0
         AND NULLIF(btrim(l.sku), '') IS NOT NULL
       GROUP BY 1, 2`,
      ctes.params,
    ),
  );
  const to = asRows(
    await sql.query(
      `SELECT o.account_id::text AS owner, NULLIF(btrim(l.sku), '') AS sku,
              MAX(NULLIF(btrim(l.product_type), '')) AS title,
              COALESCE(SUM(l.revenue), 0) AS period_revenue,
              MAX(o.ship_date)::text AS last
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       WHERE o.organization_id = $1
         AND o.source = 'hubspot' AND o.direction = 'to'
         AND o.ordering_method IN ('KEHE', 'UNFI', 'DSD')
         AND o.account_id = ANY($2::uuid[])
         AND o.ship_date > $3::date AND o.ship_date <= $4::date
         AND COALESCE(l.revenue, 0) > 0
         AND NULLIF(btrim(l.sku), '') IS NOT NULL
       GROUP BY 1, 2`,
      [organizationId, ids, addDays(scope.asOf, -365), scope.asOf],
    ),
  );
  const map = (rows: Record<string, unknown>[], via: SkuLine["via"]) =>
    rows.map((row) => ({
      owner: str(row.owner),
      via,
      sku: str(row.sku),
      title: str(row.title),
      periodRevenue: num(row.period_revenue),
      last: dateOnly(row.last),
    }));
  return [...map(through, "through"), ...map(to, "to")];
}

/** Carried SKUs: what ships through the distributor, else what it buys direct from Leilo. Same rule as the DSD map popup. */
function skuSetsByDistributor(lines: SkuLine[], keysFor: Map<string, string[]>, groupIds: Map<string, string[]>) {
  const result = new Map<string, Map<string, { title: string; periodRevenue: number; last: string | null }>>();
  for (const [id, keys] of keysFor) {
    const own = groupIds.get(id) ?? [id];
    const through = lines.filter((line) => line.via === "through" && keys.includes(line.owner));
    const picked = through.length ? through : lines.filter((line) => line.via === "to" && own.includes(line.owner));
    const skus = new Map<string, { title: string; periodRevenue: number; last: string | null }>();
    for (const line of picked) {
      const existing = skus.get(line.sku);
      skus.set(line.sku, {
        title: existing?.title || line.title,
        periodRevenue: (existing?.periodRevenue ?? 0) + line.periodRevenue,
        last: [existing?.last ?? null, line.last].filter(Boolean).sort().at(-1) ?? null,
      });
    }
    result.set(id, skus);
  }
  return result;
}

/** KEHE product dollars shipped over ordered in the period. Only KEHE has fill data. */
async function loadKeheFill(sql: Sql, organizationId: string, scope: DirectoryScope) {
  const params: unknown[] = [organizationId];
  const region = storeRegionSql(scope.region, params);
  const bind = (value: unknown) => {
    params.push(value);
    return `$${params.length}`;
  };
  const window = windowSql("o.report_week", scope.from, scope.to, bind);
  const row = asRows(
    await sql.query(
      `SELECT COALESCE(SUM(COALESCE(o.product_shipped, 0)), 0) AS shipped, COALESCE(SUM(o.product_ordered), 0) AS ordered
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1 AND ${keheFillOrderSql("o")} ${region} AND ${window}`,
      params,
    ),
  )[0];
  const ordered = num(row?.ordered);
  return ordered > 0 ? round1((num(row?.shipped) / ordered) * 100) : null;
}

function pageDistributors(all: Loadedrows, scope: DirectoryScope, filters: DistributorFilters): DistributorListPage {
  const term = filters.q.toLowerCase();
  const base = all.rows.filter(
    (row) =>
      (!term || row.name.toLowerCase().includes(term)) &&
      (!filters.state || row.states.includes(filters.state)) &&
      (!filters.owner || row.owner === filters.owner),
  );
  const byStatus = base.filter((row) => filters.status.includes(row.status));
  const kindCounts = { all: byStatus.length, dsd: 0, kehe: 0, unfi: 0, other: 0 } as DistributorListPage["kindCounts"];
  for (const row of byStatus) kindCounts[row.kind] += 1;
  const statusCounts: Record<DistributorStatus, number> = { active: 0, past: 0, prospect: 0 };
  for (const row of base) statusCounts[row.status] += 1;
  const kept = byStatus.filter((row) => !filters.kind.length || filters.kind.includes(row.kind));
  const sorted = [...kept].sort(distributorComparator(filters));
  const start = (filters.page - 1) * filters.pageSize;
  return {
    rows: sorted.slice(start, start + filters.pageSize),
    total: sorted.length,
    page: filters.page,
    pageSize: filters.pageSize,
    kindCounts,
    statusCounts,
    scope,
    filters,
    ownerOptions: [...new Set(all.rows.map((row) => row.owner).filter((v): v is string => Boolean(v)))].sort(),
    stateOptions: [...new Set(all.rows.flatMap((row) => row.states))].sort(),
  };
}

function distributorComparator(filters: DistributorFilters) {
  const sign = filters.dir === "asc" ? 1 : -1;
  const value = (row: DistributorRow): string | number | null => {
    switch (filters.sort) {
      case "name":
        return row.name.toLowerCase();
      case "kind":
        return row.kind;
      case "status":
        return STATUS_RANK[row.status];
      case "territory":
        return row.territory?.toLowerCase() ?? null;
      case "accounts":
        return row.accountsServed;
      case "locations":
        return row.locationsServed;
      case "salesTo":
        return row.salesTo;
      case "skus":
        return row.skusCarried;
      case "lastOrder":
        return row.lastOrder;
      default:
        return row.salesThrough;
    }
  };
  return (a: DistributorRow, b: DistributorRow) => {
    const left = value(a);
    const right = value(b);
    if (left === null && right !== null) return 1;
    if (right === null && left !== null) return -1;
    if (left !== null && right !== null && left !== right) return (left < right ? -1 : 1) * sign;
    return a.name.localeCompare(b.name);
  };
}

async function loadDetail(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  distributor: DistributorRow,
  meta: Meta,
): Promise<DistributorDetail> {
  const names = await loadSkuDisplayMap(sql, organizationId);
  const keys = distributor.throughKeys;
  const [monthly, served, skuLines, companySkus, contacts] = await Promise.all([
    loadMonthly(sql, organizationId, scope, meta.ids, keys),
    keys.length ? loadServed(sql, organizationId, scope, keys) : Promise.resolve(emptyServed()),
    loadSkuRows(sql, organizationId, scope, meta.ids),
    loadCompanySkus(sql, organizationId, scope, names),
    loadContacts(sql, organizationId, distributor.hubspotId ? [distributor.hubspotId] : []),
  ]);
  const carried =
    skuSetsByDistributor(skuLines, new Map([[distributor.id, keys]]), new Map([[distributor.id, meta.ids]])).get(
      distributor.id,
    ) ?? new Map();
  const skusCarried: SkuRow[] = [...carried.entries()]
    .map(([sku, info]) => ({
      sku,
      name: resolveSkuDisplayName(sku, info.title, names),
      periodRevenue: info.periodRevenue,
      lastOrdered: info.last,
      locations: 0,
    }))
    .sort((a, b) => (b.lastOrdered ?? "").localeCompare(a.lastOrdered ?? "") || b.periodRevenue - a.periodRevenue);
  const parsed = parseDistributorTerritory(meta.territory);
  return {
    distributor,
    monthly,
    skusCarried,
    skusNotCarried: companySkus.filter((entry) => !carried.has(entry.sku)),
    contacts,
    notes: { available: false },
    territoryGeometry: {
      states: parsed.states,
      counties: parsed.counties,
      metros: parsed.metros.map((metro) => ({ place: metro.place, hint: metro.hint })),
    },
    pin: meta.geocoded && meta.lat != null && meta.lng != null ? { lat: meta.lat, lng: meta.lng } : null,
    servedLocations: served.mapLocations,
    retailerAccounts: served.accounts,
    retailerLocations: served.locations,
    retailerAccountTotal: served.accountTotal,
    retailerLocationTotal: served.locationTotal,
    scope,
  };
}

function emptyServed() {
  return {
    accounts: [] as ServedRetailerRow[],
    locations: [] as ServedRetailerRow[],
    accountTotal: 0,
    locationTotal: 0,
    mapLocations: [] as { id: string; name: string; state: string | null; address: string | null }[],
  };
}

async function loadMonthly(sql: Sql, organizationId: string, scope: DirectoryScope, ids: string[], keys: string[]) {
  const year = Number(scope.asOf.slice(0, 4));
  const salesTo = Array<number>(12).fill(0);
  const salesThrough = Array<number>(12).fill(0);
  const toRows = asRows(
    await sql.query(
      `SELECT EXTRACT(month FROM o.ship_date)::int AS m, COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       WHERE o.organization_id = $1 AND o.source = 'hubspot' AND o.direction = 'to'
         AND o.ordering_method IN ('KEHE', 'UNFI', 'DSD')
         AND COALESCE(o.revenue, 0) > 0 AND o.account_id = ANY($2::uuid[])
         AND EXTRACT(year FROM o.ship_date) = $3
       GROUP BY 1`,
      [organizationId, ids, year],
    ),
  );
  for (const row of toRows) salesTo[num(row.m) - 1] = num(row.revenue);
  if (keys.length) {
    const ctes = buildCtes({ organizationId, scope });
    const keySlot = ctes.bind(keys);
    const throughRows = asRows(
      await sql.query(
        `${ctes.text}
         SELECT EXTRACT(month FROM p.ship_date)::int AS m, COALESCE(SUM(p.revenue), 0) AS revenue
         FROM paid p
         WHERE p.channel <> 'Direct'
           AND (CASE WHEN p.channel = 'DSD' THEN 'dsd:' || p.partner ELSE lower(p.channel) END) = ANY(${keySlot}::text[])
           AND EXTRACT(year FROM p.ship_date) = ${year}
         GROUP BY 1`,
        ctes.params,
      ),
    );
    for (const row of throughRows) salesThrough[num(row.m) - 1] = num(row.revenue);
  }
  return { year, salesTo, salesThrough };
}

async function loadServed(sql: Sql, organizationId: string, scope: DirectoryScope, keys: string[]) {
  const ctes = buildCtes({ organizationId, scope });
  const keySlot = ctes.bind(keys);
  const cur = windowSql("s.ship_date", scope.from, scope.to, ctes.bind);
  const prior =
    scope.compareFrom && scope.compareTo
      ? windowSql("s.ship_date", scope.compareFrom, scope.compareTo, ctes.bind)
      : "FALSE";
  const result = asRows(
    await sql.query(
      `${ctes.text},
       served AS (
         SELECT p.* FROM paid p
         WHERE p.channel <> 'Direct'
           AND (CASE WHEN p.channel = 'DSD' THEN 'dsd:' || p.partner ELSE lower(p.channel) END) = ANY(${keySlot}::text[])
       ),
       by_loc AS (
         SELECT loc_id, root_id,
                COALESCE(SUM(revenue) FILTER (WHERE ${cur}), 0) AS rev,
                COALESCE(SUM(revenue) FILTER (WHERE ${prior}), 0) AS prior_rev,
                MAX(ship_date) AS last_order
         FROM served s GROUP BY loc_id, root_id
       ),
       by_root AS (
         SELECT root_id, SUM(rev) AS rev, SUM(prior_rev) AS prior_rev, MAX(last_order) AS last_order
         FROM by_loc GROUP BY root_id
       )
       SELECT json_build_object(
         'accounts', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT ar.id, ar.name, ar.industry, ar.status, b.rev, b.prior_rev, b.last_order
            FROM by_root b JOIN acct_rows ar ON ar.id = b.root_id
            ORDER BY b.rev DESC, ar.name LIMIT 25) z),
         'locations', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT lr.id, lr.name, lr.account_id, lr.account_name, lr.industry, lr.status, lr.address, lr.state,
                   b.rev, b.prior_rev, b.last_order
            FROM by_loc b JOIN loc_rows lr ON lr.id = b.loc_id
            ORDER BY b.rev DESC, lr.name LIMIT 25) z),
         'map', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT lr.id, lr.name, lr.state, lr.address
            FROM by_loc b JOIN loc_rows lr ON lr.id = b.loc_id
            WHERE b.rev <> 0 ORDER BY lr.name LIMIT 500) z),
         'accountTotal', (SELECT COUNT(*) FROM by_root WHERE rev <> 0),
         'locationTotal', (SELECT COUNT(*) FROM by_loc WHERE rev <> 0)
       ) AS result`,
      ctes.params,
    ),
  )[0]?.result as Record<string, unknown> | undefined;

  const retailer = (row: Record<string, unknown>, level: "account" | "location"): ServedRetailerRow => ({
    id: str(row.id),
    name: str(row.name),
    accountId: level === "location" ? str(row.account_id) : null,
    accountName: level === "location" ? str(row.account_name) : null,
    industryType: blank(row.industry),
    status: statusFromKey(row.status),
    lastOrder: dateOnly(row.last_order),
    salesThrough: num(row.rev),
    priorSalesThrough: num(row.prior_rev),
  });
  return {
    accounts: asRows(result?.accounts).map((row) => retailer(row, "account")),
    locations: asRows(result?.locations).map((row) => retailer(row, "location")),
    accountTotal: num(result?.accountTotal),
    locationTotal: num(result?.locationTotal),
    mapLocations: asRows(result?.map).map((row) => ({
      id: str(row.id),
      name: str(row.name),
      state: blank(row.state),
      address: blank(row.address),
    })),
  };
}

function finite(value: unknown) {
  if (value == null) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}