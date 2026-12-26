import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { addCells } from "@/lib/pods/velocity-model";
import { DSD_PARTNER_CONFIG, dsdPartnerForCompanyId } from "@/config/dsd-partners";
import { PRODUCT_PODS } from "@/config/sku-pods";
import type { Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, round1, str, withDirectoryDb } from "@/lib/directory/db-access";
import { STATUS_RANK, pageDistributors, territoryStates } from "@/lib/directory/distributor-list";
import { loadContacts, loadPodCatalog, loadUpsellItems } from "@/lib/directory/extras";
import {
  CAN_FLAVORS_GROUP,
  itemKey,
  MIX_FLAVORS_GROUP,
  podItemsSql,
  podLineSql,
  sortFormats,
  UNREPORTED_GROUP,
} from "@/lib/directory/sku-pods";
import { isUuid } from "@/lib/directory/params";
import { statusFromKey } from "@/lib/directory/rows";
import { buildCtes, hubspotTypeSql, industrySql, windowSql, type Ctes } from "@/lib/directory/sql";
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
  type SkuKind,
  type SkuRow,
} from "@/lib/directory/types";
import { fillMetroCenters } from "@/lib/dsd-territory-map";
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
import { addDays, cityFromAccountAddress } from "@/lib/sources/sales-overview-model";

/**
 * Distributor = a HubSpot company whose Type is Active, Past, or Prospect Distributor.
 * Sales TO = paid orders placed by that company (direction "to").
 * Sales THROUGH = retailer orders on its channel: `orders.partner` for DSD partners, or the KEHE / UNFI channel.
 * Each DSD order carries its configured partner (`orders.dsd_partner_key`), resolved from the order's `dsd_partner`
 * label or `hs_source_store`. `src/config/dsd-partners.ts` maps that partner to the distributor's HubSpot company ID.
 * Distributors are never matched by name text.
 */

/** The distributor key of a retailer order in the `paid` CTE: "kehe", "unfi", or "dsd:<partner slug>". */
export const THROUGH_KEY_SQL = "(CASE WHEN p.channel = 'DSD' THEN 'dsd:' || p.partner ELSE lower(p.channel) END)";

/** Paid orders a distributor placed with Leilo. */
export const SALES_TO_SQL = `o.source = 'hubspot' AND o.direction = 'to'
         AND o.ordering_method IN ('KEHE', 'UNFI', 'DSD') AND COALESCE(o.revenue, 0) > 0`;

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

export function getDistributors({ scope, filters }: Input): Promise<Loaded<DistributorListPage>> {
  return withDirectoryDb(async (sql, organizationId) => {
    const all = await loadDistributorsWithVelocity(sql, organizationId, scope);
    return { state: "ready", data: pageDistributors(all.rows, scope, filters) };
  });
}

export function getDistributor(id: string, scope: DirectoryScope): Promise<Loaded<DistributorDetail>> {
  if (!isUuid(id)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<DistributorDetail>(async (sql, organizationId) => {
    const all = await loadDistributorsWithVelocity(sql, organizationId, scope);
    // Same-name companies share one row, so a link to any of them opens that row.
    const distributor = all.rows.find((row) => row.id === id || all.meta.get(row.id)?.ids.includes(id));
    if (!distributor) return { state: "not-found" };
    return {
      state: "ready",
      data: await loadDetail(sql, organizationId, scope, distributor, all.meta.get(distributor.id)!, all.skuRows),
    };
  });
}

type Meta = {
  /** Every HubSpot company id that shares this distributor's name. */
  ids: string[];
  territory: string | null;
  state: string | null;
  /** Stored map point: the DSD map's street pin, else the weekly address match. */
  pin: { lat: number; lng: number } | null;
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

type Loadedrows = { rows: DistributorRow[]; meta: Map<string, Meta>; skuRows: SkuLine[] };

/** Velocity comes from the shared cache, matched to each distributor by its order keys. */
async function loadDistributorsWithVelocity(sql: Sql, organizationId: string, scope: DirectoryScope): Promise<Loadedrows> {
  const [all, velocity] = await Promise.all([
    loadDistributors(sql, organizationId, scope),
    loadVelocity(distributorVelocityScope(scope)),
  ]);
  // The rest of the page still works without it. The velocity cells then say it could not be loaded.
  if (velocity.state !== "ready") return all;
  const cells = velocity.data.rows;
  const of = (keys: string[], kind: "can" | "powder") =>
    addCells(cells.filter((cell) => cell.kind === kind && keys.includes(cell.group)));
  return {
    ...all,
    rows: all.rows.map((row) => ({
      ...row,
      velocity: row.hasThroughData ? { can: of(row.throughKeys, "can"), powder: of(row.throughKeys, "powder") } : null,
    })),
  };
}

export function distributorVelocityScope(scope: Pick<DirectoryScope, "region" | "from" | "asOf" | "today">) {
  return velocityScope({
    region: scope.region,
    channel: "all",
    period: { from: scope.from, to: scope.asOf },
    today: scope.today,
    grouping: "distributor",
  });
}

async function loadDistributors(sql: Sql, organizationId: string, scope: DirectoryScope): Promise<Loadedrows> {
  const companies = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id, a.name, a.external_id AS hubspot_id, a.address,
              NULLIF(a.state_code, '') AS state, NULLIF(btrim(a.owner_name), '') AS owner,
              ${industrySql("h", "a")} AS industry,
              ${hubspotTypeSql("h", "a")} AS hubspot_type,
              NULLIF(btrim(a.distributor_territory), '') AS territory,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lat END, g.lat) AS lat,
              COALESCE(CASE WHEN a.geocode_query <> '' THEN a.lng END, g.lng) AS lng,
              a.updated_at::text AS updated
       FROM accounts a
       LEFT JOIN location_geocodes g ON g.organization_id = a.organization_id AND g.account_id = a.id AND g.status = 'matched'
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
       WHERE a.organization_id = $1
         AND a.source = 'hubspot'
         AND lower(btrim(COALESCE(${hubspotTypeSql("h", "a")}, ''))) IN ('active distributor', 'past distributor', 'prospect distributor')`,
      [organizationId],
    ),
  );
  const ids = companies.map((row) => str(row.id));
  if (!ids.length) return { rows: [], meta: new Map(), skuRows: [] };

  const [throughData, toData, invoicesById, catalog, fills] = await Promise.all([
    loadThrough(sql, organizationId, scope),
    loadToLines(sql, organizationId, scope, ids),
    loadSalesTo(sql, organizationId, scope, ids),
    loadPodCatalog(sql, organizationId),
    loadKeheFill(sql, organizationId, scope),
  ]);
  const through = throughData.flows;
  const skuRows = [...throughData.skus, ...toData.skus];
  const productPodLines = [...throughData.productPods, ...toData.productPods];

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
  const productPodsByOwner = productPodsByDistributor(productPodLines, keysFor, groupIds, skuByOwner);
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
    const lat = finite(draft.row.lat);
    const lng = finite(draft.row.lng);
    meta.set(id, {
      ids: groupIds.get(id) ?? [id],
      territory,
      state,
      pin: lat != null && lng != null ? { lat, lng } : null,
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
      states: territoryStates(parsed, state),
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
      skusCarried: itemsOf(skuByOwner.get(id), "flavor").filter((info) => info.group === CAN_FLAVORS_GROUP).length,
      mixPods: itemsOf(skuByOwner.get(id), "flavor").filter((info) => info.group === MIX_FLAVORS_GROUP).length,
      extractPods: productPodsByOwner.get(id)?.extract ?? 0,
      flakesPods: productPodsByOwner.get(id)?.flakes ?? 0,
      cansUnreported: itemsOf(skuByOwner.get(id), "other").some((info) => info.group === UNREPORTED_GROUP),
      canPodsOf: catalog.can.length,
      mixPodsOf: catalog.mix.length,
      skuFormats: sortFormats(itemsOf(skuByOwner.get(id), "format").map((info) => info.item)),
      otherProducts: [
        ...new Set(itemsOf(skuByOwner.get(id), "other").filter((info) => info.group !== UNREPORTED_GROUP).map((info) => info.group)),
      ].sort(),
      fillRatePct: keys.includes("kehe") ? fills : null,
    };
  });
  return { rows, meta, skuRows };
}

type ThroughFlow = {
  revenue: number;
  prior: number;
  locations: number;
  accounts: number;
  lastOrder: string | null;
};

/**
 * Everything that comes from retailer orders shipped through a distributor, per order key. One query, so the order scope
 * and the pod lines (src/lib/directory/sku-pods.ts) are worked out once:
 * - flows: sales, accounts and locations in the period.
 * - skus: flavors, formats and other products over the last 12 months.
 * - productPods: the locations that bought Kava extract and Kava flakes, same 12 months.
 */
async function loadThrough(sql: Sql, organizationId: string, scope: DirectoryScope) {
  const ctes = buildCtes({ organizationId, scope });
  const cur = windowSql("p.ship_date", scope.from, scope.to, ctes.bind);
  const prior =
    scope.compareFrom && scope.compareTo
      ? windowSql("p.ship_date", scope.compareFrom, scope.compareTo, ctes.bind)
      : "FALSE";
  const recent = `p.ship_date > ${ctes.bind(addDays(scope.asOf, -365))}::date AND p.ship_date <= ${ctes.asOfSlot}::date`;
  const extract = ctes.bind(PRODUCT_PODS.extract);
  const flakes = ctes.bind(PRODUCT_PODS.flakes);
  const row = asRows(
    await sql.query(
      `${ctes.text},
       flows AS (
         SELECT ${THROUGH_KEY_SQL} AS key,
                COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS revenue,
                COALESCE(SUM(p.revenue) FILTER (WHERE ${prior}), 0) AS prior,
                COUNT(DISTINCT p.loc_id) FILTER (WHERE ${cur})::int AS locations,
                COUNT(DISTINCT p.root_id) FILTER (WHERE ${cur})::int AS accounts,
                (MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${ctes.asOfSlot}::date))::text AS last_order
         FROM paid p
         WHERE p.channel <> 'Direct'
         GROUP BY 1
       ),
       skus AS (
         SELECT ${THROUGH_KEY_SQL} AS owner, p.kind, p.item, p.grp, p.pipeline,
                COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS period_revenue,
                MAX(p.ship_date)::text AS last
         FROM (${podItemsSql("pod_line", ["channel", "partner", "pipeline"])}) p
         WHERE p.channel <> 'Direct' AND ${recent}
         GROUP BY 1, 2, 3, 4, 5
       ),
       product_pods AS (
         SELECT ${THROUGH_KEY_SQL} AS owner,
                ARRAY_AGG(DISTINCT p.loc_id::text) FILTER (WHERE p.product_type = ${extract}) AS extract,
                ARRAY_AGG(DISTINCT p.loc_id::text) FILTER (WHERE p.product_type = ${flakes}) AS flakes
         FROM pod_line p
         WHERE p.channel <> 'Direct' AND p.product_type IN (${extract}, ${flakes}) AND ${recent}
         GROUP BY 1
       )
       SELECT (SELECT json_agg(row_to_json(f)) FROM flows f) AS flows,
              (SELECT json_agg(row_to_json(s)) FROM skus s) AS skus,
              (SELECT json_agg(row_to_json(k)) FROM product_pods k) AS product_pods`,
      ctes.params,
    ),
  )[0];
  const flows = new Map<string, ThroughFlow>();
  for (const flow of asRows(row?.flows)) {
    flows.set(str(flow.key), {
      revenue: num(flow.revenue),
      prior: num(flow.prior),
      locations: num(flow.locations),
      accounts: num(flow.accounts),
      lastOrder: dateOnly(flow.last_order),
    });
  }
  return { flows, skus: toSkuLines(row?.skus, "through"), productPods: toProductPodLines(row?.product_pods, "through") };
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
         AND ${SALES_TO_SQL}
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

type SkuLine = {
  owner: string;
  via: "through" | "to";
  key: string;
  kind: SkuKind;
  item: string;
  group: string;
  pipeline: string;
  periodRevenue: number;
  last: string | null;
};

type SkuInfo = { kind: SkuKind; item: string; group: string; periodRevenue: number; last: string | null };

/** The same products and Kava extract / Kava flakes, from what each distributor company bought from Leilo itself. */
async function loadToLines(sql: Sql, organizationId: string, scope: DirectoryScope, ids: string[]) {
  const params: unknown[] = [organizationId, ids, addDays(scope.asOf, -365), scope.asOf, PRODUCT_PODS.extract, PRODUCT_PODS.flakes];
  const cur = windowSql("ship_date", scope.from, scope.to, (value) => {
    params.push(value);
    return `$${params.length}`;
  });
  const row = asRows(
    await sql.query(
      `WITH to_orders AS (
         SELECT o.id AS order_id, o.account_id::text AS owner, o.ship_date
         FROM orders o
         WHERE o.organization_id = $1
           AND o.source = 'hubspot' AND o.direction = 'to'
           AND o.ordering_method IN ('KEHE', 'UNFI', 'DSD')
           AND o.account_id = ANY($2::uuid[])
           AND o.ship_date > $3::date AND o.ship_date <= $4::date
       ),
       to_line AS (${podLineSql({ orders: "to_orders", orgSlot: "$1", keep: ["owner", "ship_date"] })}),
       skus AS (
         SELECT owner, kind, item, grp, pipeline,
                COALESCE(SUM(revenue) FILTER (WHERE ${cur}), 0) AS period_revenue,
                MAX(ship_date)::text AS last
         FROM (${podItemsSql("to_line", ["owner", "pipeline"])}) x
         GROUP BY 1, 2, 3, 4, 5
       ),
       product_pods AS (
         SELECT owner,
                ARRAY_AGG(DISTINCT owner) FILTER (WHERE product_type = $5) AS extract,
                ARRAY_AGG(DISTINCT owner) FILTER (WHERE product_type = $6) AS flakes
         FROM to_line
         WHERE product_type IN ($5, $6)
         GROUP BY owner
       )
       SELECT (SELECT json_agg(row_to_json(s)) FROM skus s) AS skus,
              (SELECT json_agg(row_to_json(k)) FROM product_pods k) AS product_pods`,
      params,
    ),
  )[0];
  return { skus: toSkuLines(row?.skus, "to"), productPods: toProductPodLines(row?.product_pods, "to") };
}

function toSkuLines(value: unknown, via: SkuLine["via"]): SkuLine[] {
  return asRows(value).map((row) => ({
    owner: str(row.owner),
    via,
    key: itemKey(str(row.kind), str(row.item)),
    kind: str(row.kind) as SkuKind,
    item: str(row.item),
    group: str(row.grp),
    pipeline: str(row.pipeline),
    periodRevenue: num(row.period_revenue),
    last: dateOnly(row.last),
  }));
}

/** What it carries: what ships through the distributor, else what it buys direct from Leilo. Same rule as the DSD map popup. */
function skuSetsByDistributor(lines: SkuLine[], keysFor: Map<string, string[]>, groupIds: Map<string, string[]>) {
  const result = new Map<string, { items: Map<string, SkuInfo>; pipelines: string[]; via: SkuLine["via"] }>();
  for (const [id, keys] of keysFor) {
    const own = groupIds.get(id) ?? [id];
    const through = lines.filter((line) => line.via === "through" && keys.includes(line.owner));
    const picked = through.length ? through : lines.filter((line) => line.via === "to" && own.includes(line.owner));
    const items = new Map<string, SkuInfo>();
    for (const line of picked) {
      const existing = items.get(line.key);
      items.set(line.key, {
        kind: line.kind,
        item: line.item,
        group: line.group,
        periodRevenue: (existing?.periodRevenue ?? 0) + line.periodRevenue,
        last: [existing?.last ?? null, line.last].filter(Boolean).sort().at(-1) ?? null,
      });
    }
    result.set(id, { items, pipelines: [...new Set(picked.map((line) => line.pipeline))], via: through.length ? "through" : "to" });
  }
  return result;
}

type ProductPodLine = { owner: string; via: SkuLine["via"]; extract: string[]; flakes: string[] };

/**
 * Kava extract and Kava flakes PODs, 12 months: the locations that bought each product type through an order key, or
 * the distributor company itself when it bought it from Leilo. Same window and rules as the other distributor PODs.
 */
function toProductPodLines(value: unknown, via: SkuLine["via"]): ProductPodLine[] {
  const list = (ids: unknown) => (Array.isArray(ids) ? ids.map(String) : []);
  return asRows(value).map((row) => ({ owner: str(row.owner), via, extract: list(row.extract), flakes: list(row.flakes) }));
}

/** Distinct locations per distributor, from the same source (through or its own orders) its other PODs use. */
function productPodsByDistributor(
  lines: ProductPodLine[],
  keysFor: Map<string, string[]>,
  groupIds: Map<string, string[]>,
  skuSets: Map<string, { via: SkuLine["via"] }>,
) {
  const result = new Map<string, { extract: number; flakes: number }>();
  for (const [id, keys] of keysFor) {
    const own = groupIds.get(id) ?? [id];
    const via = skuSets.get(id)?.via ?? "to";
    const picked = lines.filter((line) => line.via === via && (via === "through" ? keys.includes(line.owner) : own.includes(line.owner)));
    // A distributor buying from Leilo is one location, however many same-name companies it has.
    const count = (pick: (line: ProductPodLine) => string[]) =>
      via === "through" ? new Set(picked.flatMap(pick)).size : picked.some((line) => pick(line).length > 0) ? 1 : 0;
    result.set(id, { extract: count((line) => line.extract), flakes: count((line) => line.flakes) });
  }
  return result;
}

function itemsOf(set: { items: Map<string, SkuInfo> } | undefined, kind: SkuKind) {
  return [...(set?.items.values() ?? [])].filter((info) => info.kind === kind);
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

async function loadDetail(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  distributor: DistributorRow,
  meta: Meta,
  skuLines: SkuLine[],
): Promise<DistributorDetail> {
  const keys = distributor.throughKeys;
  const parsed = parseDistributorTerritory(meta.territory);
  const metros = parsed.metros.map((metro) => ({ place: metro.place, hint: metro.hint, lat: null, lng: null }));
  const set = skuSetsByDistributor(skuLines, new Map([[distributor.id, keys]]), new Map([[distributor.id, meta.ids]])).get(
    distributor.id,
  );
  const [salesTo, served, companySkus, contacts] = await Promise.all([
    loadMonthlyTo(sql, organizationId, scope, meta.ids),
    keys.length ? loadServed(sql, organizationId, scope, keys) : NOTHING_SERVED,
    loadUpsellItems(sql, organizationId, set?.pipelines ?? []),
    loadContacts(sql, organizationId, distributor.hubspotId ? [distributor.hubspotId] : []),
    fillMetroCenters(sql, [{ metros, city: cityFromAccountAddress(distributor.address), region: meta.state }]),
  ]);
  const skusCarried: SkuRow[] = [...(set?.items.entries() ?? [])].map(([key, info]) => ({
    sku: key,
    name: info.item,
    kind: info.kind,
    group: info.group,
    periodRevenue: info.periodRevenue,
    lastOrdered: info.last,
    locations: 0,
    carried: true,
  }));
  return {
    distributor,
    companyIds: meta.ids,
    skusFrom: set?.via ?? "to",
    monthly: { year: monthlyYear(scope), salesTo, salesThrough: served.salesThrough },
    skusCarried,
    skusNotCarried: companySkus,
    contacts,
    notes: { available: false },
    territoryGeometry: {
      states: parsed.states,
      counties: parsed.counties,
      metros,
    },
    pin: meta.pin,
    servedPins: served.pins,
    retailerAccounts: served.accounts,
    retailerLocations: served.locations,
    scope,
  };
}

function monthlyYear(scope: DirectoryScope) {
  return Number(scope.asOf.slice(0, 4));
}

/** Twelve months from rows of { m, revenue }. */
function byMonth(value: unknown) {
  const months = Array<number>(12).fill(0);
  for (const row of asRows(value)) months[num(row.m) - 1] = num(row.revenue);
  return months;
}

async function loadMonthlyTo(sql: Sql, organizationId: string, scope: DirectoryScope, ids: string[]) {
  return byMonth(
    await sql.query(
      `SELECT EXTRACT(month FROM o.ship_date)::int AS m, COALESCE(SUM(o.revenue), 0) AS revenue
       FROM orders o
       WHERE o.organization_id = $1 AND ${SALES_TO_SQL} AND o.account_id = ANY($2::uuid[])
         AND EXTRACT(year FROM o.ship_date) = $3 AND o.ship_date <= $4::date
       GROUP BY 1`,
      [organizationId, ids, monthlyYear(scope), scope.asOf],
    ),
  );
}

/** Retailers with a paid order on these keys, per location (`by_loc`) and per account (`by_root`). */
export function servedSql(ctes: Ctes, scope: DirectoryScope, keys: string[]) {
  const cur = windowSql("p.ship_date", scope.from, scope.to, ctes.bind);
  return `${ctes.text},
       by_loc AS (
         SELECT p.loc_id, p.root_id,
                COUNT(*) FILTER (WHERE ${cur})::int AS orders,
                COALESCE(SUM(p.revenue) FILTER (WHERE ${cur}), 0) AS rev,
                MAX(p.ship_date) FILTER (WHERE p.ship_date <= ${ctes.asOfSlot}::date) AS last_order
         FROM paid p
         WHERE p.channel <> 'Direct' AND ${THROUGH_KEY_SQL} = ANY(${ctes.bind(keys)}::text[])
         GROUP BY p.loc_id, p.root_id
       ),
       by_root AS (
         SELECT root_id, SUM(orders)::int AS orders, SUM(rev) AS rev, MAX(last_order) AS last_order
         FROM by_loc GROUP BY root_id
       )`;
}

/** Table rows on the page. The drawer and the Accounts list hold the rest. */
const SERVED_ROWS = 25;
/** Pins on the territory map, largest first, so a KEHE page does not read thousands of coordinates. */
const SERVED_PINS = 1000;

const NOTHING_SERVED = { salesThrough: byMonth([]), accounts: [], locations: [], pins: [] };

/** Sales through by month, and the retailers served, from one pass over the orders on these keys. */
async function loadServed(sql: Sql, organizationId: string, scope: DirectoryScope, keys: string[]) {
  const ctes = buildCtes({ organizationId, scope });
  const result = asRows(
    await sql.query(
      `${servedSql(ctes, scope, keys)}
       SELECT json_build_object(
         'monthly', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT EXTRACT(month FROM p.ship_date)::int AS m, COALESCE(SUM(p.revenue), 0) AS revenue
            FROM paid p
            WHERE p.channel <> 'Direct'
              AND ${THROUGH_KEY_SQL} = ANY(${ctes.bind(keys)}::text[])
              AND EXTRACT(year FROM p.ship_date) = ${monthlyYear(scope)} AND p.ship_date <= ${ctes.asOfSlot}::date
            GROUP BY 1) z),
         'accounts', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT ar.id, ar.name, ar.industry, ar.status, b.rev, b.last_order
            FROM by_root b JOIN acct_rows ar ON ar.id = b.root_id
            WHERE b.orders > 0
            ORDER BY b.rev DESC, ar.name LIMIT ${SERVED_ROWS}) z),
         'locations', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT lr.id, lr.name, lr.account_id, lr.account_name, lr.industry, lr.status, b.rev, b.last_order
            FROM by_loc b JOIN loc_rows lr ON lr.id = b.loc_id
            WHERE b.orders > 0
            ORDER BY b.rev DESC, lr.name LIMIT ${SERVED_ROWS}) z),
         'pins', (SELECT COALESCE(json_agg(row_to_json(z)), '[]'::json) FROM (
            SELECT a.id, a.name, NULLIF(a.state_code, '') AS state, g.lat, g.lng, b.rev
            FROM by_loc b
            JOIN accounts a ON a.id = b.loc_id
            JOIN location_geocodes g ON g.organization_id = $1 AND g.account_id = b.loc_id
            WHERE b.orders > 0 AND g.status = 'matched' AND g.lat IS NOT NULL AND g.lng IS NOT NULL
            ORDER BY b.rev DESC, a.name LIMIT ${SERVED_PINS}) z)
       ) AS result`,
      ctes.params,
    ),
  )[0]?.result as Record<string, unknown> | undefined;

  const retailer = (row: Record<string, unknown>): ServedRetailerRow => ({
    id: str(row.id),
    name: str(row.name),
    accountId: blank(row.account_id),
    accountName: blank(row.account_name),
    industryType: blank(row.industry),
    status: statusFromKey(row.status),
    lastOrder: dateOnly(row.last_order),
    salesThrough: num(row.rev),
  });
  return {
    salesThrough: byMonth(result?.monthly),
    accounts: asRows(result?.accounts).map(retailer),
    locations: asRows(result?.locations).map(retailer),
    pins: asRows(result?.pins).map((row) => ({
      id: str(row.id),
      name: str(row.name),
      state: blank(row.state),
      lat: num(row.lat),
      lng: num(row.lng),
      salesThrough: num(row.rev),
    })),
  };
}

function finite(value: unknown) {
  if (value == null) return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}