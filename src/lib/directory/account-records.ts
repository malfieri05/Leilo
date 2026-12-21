import { asRows, dateOnly, num, str, withDirectoryDb } from "@/lib/directory/db-access";
import { companyHrefs } from "@/lib/directory/company-links";
import { isUuid } from "@/lib/directory/params";
import { buildCtes, windowSql } from "@/lib/directory/sql";
import type { DirectoryScope, Loaded } from "@/lib/directory/types";
import type { OrderRecord } from "@/lib/metric-records-model";

export const ACCOUNT_ORDER_SETS = ["lifetime", "period", "last-order"] as const;
export type AccountOrderSet = (typeof ACCOUNT_ORDER_SETS)[number];

export type OrdersTarget = { level: "account" | "location"; id: string };

/**
 * Orders behind an account or location tile: the same paid orders, region, and period the tile adds up. An account
 * covers all its locations. `last-order` is every order on the last order date.
 */
export function getAccountOrders(
  target: OrdersTarget,
  scope: DirectoryScope,
  set: AccountOrderSet,
): Promise<Loaded<OrderRecord[]>> {
  if (!isUuid(target.id)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<OrderRecord[]>(async (sql, organizationId) => {
    const ctes = buildCtes({
      organizationId,
      scope,
      ...(target.level === "location" ? { locationId: target.id } : { rootId: target.id }),
    });
    const where =
      set === "period"
        ? windowSql("p.ship_date", scope.from, scope.to, ctes.bind)
        : set === "last-order"
          ? `p.ship_date = (SELECT MAX(x.ship_date) FROM paid x WHERE x.ship_date <= ${ctes.asOfSlot}::date)`
          : "TRUE";
    const rows = asRows(
      await sql.query(
        `${ctes.text}
         SELECT o.id::text AS id, o.external_id AS hubspot_id,
                COALESCE(NULLIF(split_part(o.tags, ' | ', 1), ''), NULLIF(o.reference, ''), o.external_id) AS reference,
                a.name AS company, a.id::text AS company_id, p.ship_date::text AS ship_date, p.revenue, p.channel
         FROM paid p
         JOIN orders o ON o.id = p.order_id
         JOIN accounts a ON a.id = p.loc_id
         WHERE ${where}
         ORDER BY p.ship_date DESC, o.id`,
        ctes.params,
      ),
    );
    const hrefs = await companyHrefs(sql, organizationId, rows.map((row) => str(row.company_id)));
    return {
      state: "ready",
      data: rows.map((row) => ({
        kind: "order",
        id: str(row.id),
        orderNumber: str(row.reference),
        company: str(row.company),
        companyId: str(row.company_id),
        companyHref: hrefs.get(str(row.company_id)),
        date: dateOnly(row.ship_date) ?? "",
        amount: num(row.revenue),
        channel: str(row.channel),
        hubspotId: str(row.hubspot_id),
      })),
    };
  });
}
