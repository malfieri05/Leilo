import { loadCompanyContacts } from "@/lib/activity/queries";
import type { Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { buildCtes } from "@/lib/directory/sql";
import type {
  BuysThroughChannel,
  ContactRow,
  DetailExtras,
  DirectoryScope,
  MonthlyRevenue,
  OrderHistoryRow,
  SkuKind,
  SkuRow,
  UpsellItem,
} from "@/lib/directory/types";
import { addDays, shiftYears } from "@/lib/sources/sales-overview-model";
import { ACTIVE_STATUS, FOUR_PACKS, POD_TYPES, SINGLE_CANS } from "@/config/sku-pods";
import { CAN_FLAVORS_GROUP, itemKey, MIX_FLAVORS_GROUP, podItemsSql } from "@/lib/directory/sku-pods";
import { DSD_PIPELINE, KEHE_PIPELINE, ORDER_PIPELINE } from "@/lib/sources/sku-crosswalk";

export type ExtrasTarget = {
  rootId?: string | null;
  locationId?: string | null;
  /** HubSpot company ids whose contacts belong on the page. */
  contactCompanyIds: string[];
};

export async function loadExtras(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  target: ExtrasTarget,
): Promise<DetailExtras> {
  const [monthly, orders, skuData, contacts] = await Promise.all([
    loadMonthly(sql, organizationId, scope, target),
    loadOrders(sql, organizationId, scope, target),
    loadSkus(sql, organizationId, scope, target),
    loadContacts(sql, organizationId, target.contactCompanyIds),
  ]);
  const skus = skuData.rows;
  const companySkus = await loadUpsellItems(sql, organizationId, skuData.pipelines);
  return {
    monthly,
    orders: orders.rows,
    orderCount: orders.total,
    skus,
    companySkus,
    contacts,
    notes: { available: false },
  };
}

async function loadMonthly(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  target: ExtrasTarget,
): Promise<MonthlyRevenue> {
  const year = Number(scope.asOf.slice(0, 4));
  const ctes = buildCtes({ organizationId, scope, rootId: target.rootId, locationId: target.locationId });
  const priorAsOf = ctes.bind(shiftYears(scope.asOf, -1));
  const rows = asRows(
    await sql.query(
      `${ctes.text}
       SELECT EXTRACT(year FROM p.ship_date)::int AS y,
              EXTRACT(month FROM p.ship_date)::int AS m,
              COALESCE(SUM(p.revenue), 0) AS revenue,
              COALESCE(SUM(p.revenue) FILTER (
                WHERE p.ship_date <= CASE WHEN EXTRACT(year FROM p.ship_date) = ${year} THEN ${ctes.asOfSlot}::date ELSE ${priorAsOf}::date END
              ), 0) AS to_date
       FROM paid p
       WHERE EXTRACT(year FROM p.ship_date) IN (${year}, ${year - 1})
       GROUP BY 1, 2`,
      ctes.params,
    ),
  );
  const current = Array<number>(12).fill(0);
  const prior = Array<number>(12).fill(0);
  const asOfMonth = Number(scope.asOf.slice(5, 7)) - 1;
  const toDate = { current: 0, prior: 0 };
  for (const row of rows) {
    const month = num(row.m) - 1;
    if (month < 0 || month > 11) continue;
    if (num(row.y) === year) current[month] = num(row.revenue);
    else prior[month] = num(row.revenue);
    if (month === asOfMonth) toDate[num(row.y) === year ? "current" : "prior"] = num(row.to_date);
  }
  return { currentYear: year, priorYear: year - 1, current, prior, toDate };
}

async function loadOrders(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  target: ExtrasTarget,
): Promise<{ rows: OrderHistoryRow[]; total: number }> {
  const ctes = buildCtes({ organizationId, scope, rootId: target.rootId, locationId: target.locationId });
  const rows = asRows(
    await sql.query(
      `${ctes.text}
       SELECT o.id::text AS id,
              COALESCE(NULLIF(split_part(o.tags, ' | ', 1), ''), NULLIF(o.reference, ''), o.external_id) AS reference,
              p.ship_date::text AS ship_date, p.revenue, p.channel, NULLIF(p.partner, '') AS partner,
              a.id::text AS loc_id, a.name AS loc_name,
              COUNT(*) OVER()::int AS total
       FROM paid p
       JOIN orders o ON o.id = p.order_id
       JOIN accounts a ON a.id = p.loc_id
       ORDER BY p.ship_date DESC, o.id
       LIMIT 100`,
      ctes.params,
    ),
  );
  return {
    total: rows.length ? num(rows[0]?.total) : 0,
    rows: rows.map((row) => ({
      id: str(row.id),
      reference: str(row.reference),
      shipDate: dateOnly(row.ship_date) ?? "",
      revenue: num(row.revenue),
      channel: str(row.channel) as BuysThroughChannel,
      partner: blank(row.partner),
      locationId: str(row.loc_id),
      locationName: str(row.loc_name),
    })),
  };
}

async function loadSkus(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  target: ExtrasTarget,
): Promise<{ rows: SkuRow[]; pipelines: string[] }> {
  const input = { organizationId, scope, rootId: target.rootId, locationId: target.locationId };
  const ctes = buildCtes(input);
  const pipeCtes = buildCtes(input);
  // Same 90-day window as the PODs count in sql.ts.
  const recent = `ship_date > ${ctes.bind(addDays(scope.asOf, -90))}::date AND ship_date <= ${ctes.asOfSlot}::date`;
  const [items, pipes] = await Promise.all([
    sql.query(
      `${ctes.text}
       SELECT kind, item, grp,
              COALESCE(SUM(revenue) FILTER (WHERE ${periodSql(scope, ctes.bind)}), 0) AS period_revenue,
              MAX(ship_date)::text AS last_ordered,
              COUNT(DISTINCT loc_id)::int AS locations,
              COUNT(DISTINCT loc_id) FILTER (WHERE ${recent})::int AS carried_locations
       FROM (${podItemsSql("pod_line", ["loc_id"])}) x
       GROUP BY 1, 2, 3`,
      ctes.params,
    ),
    sql.query(`${pipeCtes.text} SELECT DISTINCT pipeline FROM pod_line WHERE pipeline IS NOT NULL`, pipeCtes.params),
  ]);
  const rows = asRows(items).map((row) => ({
    sku: itemKey(str(row.kind), str(row.item)),
    name: str(row.item),
    kind: str(row.kind) as SkuKind,
    group: str(row.grp),
    periodRevenue: num(row.period_revenue),
    lastOrdered: dateOnly(row.last_ordered),
    locations: num(row.locations),
    carried: num(row.carried_locations) > 0,
    carriedLocations: num(row.carried_locations),
  }));
  return { rows, pipelines: asRows(pipes).map((row) => str(row.pipeline)) };
}

function periodSql(scope: DirectoryScope, bind: (value: unknown) => string) {
  const parts: string[] = [];
  if (scope.from) parts.push(`ship_date >= ${bind(scope.from)}::date`);
  if (scope.to) parts.push(`ship_date <= ${bind(scope.to)}::date`);
  return parts.length ? parts.join(" AND ") : "TRUE";
}

const PIPELINE_LABELS: Record<string, string> = {
  [ORDER_PIPELINE]: "Direct",
  [KEHE_PIPELINE]: "KEHE",
  [DSD_PIPELINE]: "DSD",
};

/** Active POD flavors from the crosswalk sheet, in sheet order: the "of 6" and "of 3" totals. */
export type PodCatalog = { can: string[]; mix: string[] };

export async function loadPodCatalog(sql: Sql, organizationId: string): Promise<PodCatalog> {
  const rows = asRows(
    await sql.query(
      `SELECT s.pod_type, f.flavor
       FROM sku_crosswalk_skus s
       CROSS JOIN LATERAL unnest(s.pod_flavors) WITH ORDINALITY AS f(flavor, n)
       WHERE s.organization_id = $1 AND s.status = $2 AND s.pod_type IS NOT NULL
       ORDER BY s.position, f.n`,
      [organizationId, ACTIVE_STATUS],
    ),
  );
  const pick = (type: string) => [...new Set(rows.filter((row) => row.pod_type === type).map((row) => str(row.flavor)))];
  return { can: pick(POD_TYPES.can), mix: pick(POD_TYPES.drinkMix) };
}

/**
 * What to suggest when it is not carried, all from Active rows of the crosswalk sheet: missing can and Kava powder
 * flavors, 4-packs where the channel sells them (a paid 4-pack line item in that pipeline), and the other active formats
 * (variety packs, Kava powder sticks). Never retired items, samples or non-product lines. Single cans are not suggested
 * as a format; the missing flavors cover them. `pipelines` are the HubSpot pipelines the target buys through; none
 * means Direct.
 */
export async function loadUpsellItems(sql: Sql, organizationId: string, pipelines: string[]): Promise<UpsellItem[]> {
  const channels = pipelines.length ? pipelines : [ORDER_PIPELINE];
  const [catalog, marked, fourPacks] = await Promise.all([
    loadPodCatalog(sql, organizationId),
    sql.query(
      `SELECT format_label, MIN(position) AS position FROM sku_crosswalk_skus
       WHERE organization_id = $1 AND upsell AND format_label <> ALL ($2::text[])
       GROUP BY format_label ORDER BY 2`,
      [organizationId, [SINGLE_CANS, FOUR_PACKS]],
    ),
    sql.query(
      `SELECT DISTINCT cl.pipeline, r.pod_flavors[1] AS flavor
       FROM sku_crosswalk_lines cl
       JOIN sku_crosswalk_skus r ON r.organization_id = cl.organization_id AND r.master_sku = cl.master_sku
       WHERE cl.organization_id = $1 AND cl.pipeline = ANY ($2::text[]) AND r.upsell
         AND r.format_label = $3 AND cardinality(r.pod_flavors) = 1 AND cl.line_type NOT ILIKE 'sample%'`,
      [organizationId, channels, FOUR_PACKS],
    ),
  ]);
  const flavor = (name: string, group: string): UpsellItem => ({ sku: itemKey("flavor", name), name, kind: "flavor", group });
  const items: UpsellItem[] = [
    ...catalog.can.map((name) => flavor(name, CAN_FLAVORS_GROUP)),
    ...catalog.mix.map((name) => flavor(name, MIX_FLAVORS_GROUP)),
  ];
  const packs = asRows(fourPacks);
  if (packs.length) {
    const note = channels
      .map((pipeline) => {
        const flavors = catalog.can.filter((name) => packs.some((row) => row.pipeline === pipeline && row.flavor === name));
        return flavors.length ? `${PIPELINE_LABELS[pipeline] ?? pipeline}: ${flavors.join(", ")}` : "";
      })
      .filter(Boolean)
      .join(". ");
    items.push({ sku: itemKey("format", FOUR_PACKS), name: FOUR_PACKS, kind: "format", group: "Formats", note });
  }
  for (const row of asRows(marked)) {
    const format = str(row.format_label);
    items.push({ sku: itemKey("format", format), name: format, kind: "format", group: "Formats" });
  }
  return items;
}

export async function loadContacts(sql: Sql, organizationId: string, companyIds: string[]): Promise<ContactRow[]> {
  const contacts = await loadCompanyContacts(sql, organizationId, companyIds);
  return contacts.map((contact) => ({
    id: contact.id,
    name: contact.name,
    email: contact.email,
    phone: contact.phone,
    jobTitle: contact.jobTitle,
  }));
}