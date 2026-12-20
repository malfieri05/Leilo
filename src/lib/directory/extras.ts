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
  SkuRow,
} from "@/lib/directory/types";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { addDays, shiftYears } from "@/lib/sources/sales-overview-model";
import { loadSkuDisplayMap, resolveSkuDisplayName, type SkuDisplayMap } from "@/lib/sources/sku-display";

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
  const names = await loadSkuDisplayMap(sql, organizationId);
  const [monthly, orders, skus, companySkus, contacts] = await Promise.all([
    loadMonthly(sql, organizationId, scope, target),
    loadOrders(sql, organizationId, scope, target),
    loadSkus(sql, organizationId, scope, target, names),
    loadCompanySkus(sql, organizationId, scope, names),
    loadContacts(sql, organizationId, target.contactCompanyIds),
  ]);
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
  names: SkuDisplayMap,
): Promise<SkuRow[]> {
  const ctes = buildCtes({ organizationId, scope, rootId: target.rootId, locationId: target.locationId });
  // Same 90-day window as the SKUs carried count in sql.ts.
  const recent = `p.ship_date > ${ctes.bind(addDays(scope.asOf, -90))}::date AND p.ship_date <= ${ctes.asOfSlot}::date`;
  const rows = asRows(
    await sql.query(
      `${ctes.text}
       SELECT NULLIF(btrim(l.sku), '') AS sku,
              MAX(NULLIF(btrim(l.product_type), '')) AS title,
              COALESCE(SUM(l.revenue) FILTER (WHERE ${periodSql(scope, ctes.bind)}), 0) AS period_revenue,
              MAX(p.ship_date)::text AS last_ordered,
              COUNT(DISTINCT p.loc_id)::int AS locations,
              COUNT(DISTINCT p.loc_id) FILTER (WHERE ${recent})::int AS carried_locations
       FROM paid p
       JOIN order_lines l ON l.order_id = p.order_id
       WHERE NULLIF(btrim(l.sku), '') IS NOT NULL
         AND COALESCE(l.revenue, 0) > 0
       GROUP BY 1
       ORDER BY MAX(p.ship_date) DESC, 3 DESC, 1`,
      ctes.params,
    ),
  );
  return rows.map((row) => ({
    sku: str(row.sku),
    name: resolveSkuDisplayName(str(row.sku), str(row.title), names),
    periodRevenue: num(row.period_revenue),
    lastOrdered: dateOnly(row.last_ordered),
    locations: num(row.locations),
    carried: num(row.carried_locations) > 0,
    carriedLocations: num(row.carried_locations),
  }));
}

function periodSql(scope: DirectoryScope, bind: (value: unknown) => string) {
  const parts: string[] = [];
  if (scope.from) parts.push(`p.ship_date >= ${bind(scope.from)}::date`);
  if (scope.to) parts.push(`p.ship_date <= ${bind(scope.to)}::date`);
  return parts.length ? parts.join(" AND ") : "TRUE";
}

/** SKUs that sold to any retailer in the last 12 months. Used for "Not carried" tags. */
export async function loadCompanySkus(
  sql: Sql,
  organizationId: string,
  scope: DirectoryScope,
  names: SkuDisplayMap,
) {
  const rows = asRows(
    await sql.query(
      `SELECT NULLIF(btrim(l.sku), '') AS sku, MAX(NULLIF(btrim(l.product_type), '')) AS title
       FROM orders o
       JOIN order_lines l ON l.order_id = o.id
       WHERE o.organization_id = $1
         AND ${hubspotRetailerPaidSql("o")}
         AND o.ship_date > $2::date AND o.ship_date <= $3::date
         AND COALESCE(l.revenue, 0) > 0
         AND NULLIF(btrim(l.sku), '') IS NOT NULL
       GROUP BY 1
       HAVING SUM(l.revenue) > 0
       ORDER BY SUM(l.revenue) DESC, 1`,
      [organizationId, addDays(scope.asOf, -365), scope.asOf],
    ),
  );
  return rows.map((row) => ({
    sku: str(row.sku),
    name: resolveSkuDisplayName(str(row.sku), str(row.title), names),
  }));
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