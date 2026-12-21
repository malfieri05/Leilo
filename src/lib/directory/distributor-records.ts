import { asRows, dateOnly, num, str, withDirectoryDb } from "@/lib/directory/db-access";
import { companyHrefs } from "@/lib/directory/company-links";
import { SALES_TO_SQL, THROUGH_KEY_SQL, servedSql } from "@/lib/directory/distributors";
import { isUuid } from "@/lib/directory/params";
import { statusFromKey } from "@/lib/directory/rows";
import { buildCtes, windowSql } from "@/lib/directory/sql";
import type { DirectoryScope, Loaded } from "@/lib/directory/types";
import type { LocationRecord, OrderRecord } from "@/lib/metric-records-model";

export const DISTRIBUTOR_RECORD_SETS = [
  "sales-to",
  "sales-through",
  "last-order",
  "served-accounts",
  "served-locations",
] as const;
export type DistributorRecordSet = (typeof DISTRIBUTOR_RECORD_SETS)[number];

/** A distributor's company records (same-name records share one page) and the order keys credited to it. */
export type DistributorTarget = { level: "distributor"; ids: string[]; keys: string[] };

/** The records behind a distributor tile, under the same order, region, and period rules the tile uses. */
export function getDistributorRecords(
  target: DistributorTarget,
  scope: DirectoryScope,
  set: DistributorRecordSet,
): Promise<Loaded<OrderRecord[] | LocationRecord[]>> {
  if (!target.ids.length || !target.ids.every(isUuid)) return Promise.resolve({ state: "not-found" });
  return withDirectoryDb<OrderRecord[] | LocationRecord[]>(async (sql, organizationId) => {
    const ctes = buildCtes({ organizationId, scope });

    if (set === "served-accounts" || set === "served-locations") {
      const accounts = set === "served-accounts";
      const rows = asRows(
        await sql.query(
          `${servedSql(ctes, scope, target.keys)}
           SELECT r.id::text AS id, r.name, r.hubspot_id, r.status, ${accounts ? "''" : "r.state"} AS state,
                  b.orders, b.rev, b.last_order::text AS last_order, r.skus, r.mix_pods, r.extract_pods, r.flakes_pods, r.cans_unreported
           FROM ${accounts ? "by_root b JOIN acct_rows r ON r.id = b.root_id" : "by_loc b JOIN loc_rows r ON r.id = b.loc_id"}
           WHERE b.orders > 0
           ORDER BY b.rev DESC, r.name`,
          ctes.params,
        ),
      );
      return {
        state: "ready",
        data: rows.map((row) => ({
          kind: "location",
          id: str(row.id),
          name: str(row.name),
          href: `/${accounts ? "accounts" : "locations"}/${str(row.id)}`,
          status: statusFromKey(row.status),
          state: str(row.state),
          lastOrderDate: dateOnly(row.last_order) ?? "",
          orders: num(row.orders),
          revenue: num(row.rev),
          skus: num(row.skus),
          mixPods: num(row.mix_pods),
          extractPods: num(row.extract_pods),
          flakesPods: num(row.flakes_pods),
          cansUnreported: row.cans_unreported === true,
          hasOrdered: true,
          hubspotId: str(row.hubspot_id),
        })),
      };
    }

    const flow = `flow AS (
      SELECT p.order_id, p.loc_id, p.ship_date, p.revenue, p.channel, 'through' AS dir
      FROM paid p
      WHERE p.channel <> 'Direct' AND ${THROUGH_KEY_SQL} = ANY(${ctes.bind(target.keys)}::text[])
      UNION ALL
      SELECT o.id, o.account_id, o.ship_date, o.revenue, o.ordering_method, 'to'
      FROM orders o
      WHERE o.organization_id = $1 AND ${SALES_TO_SQL}
        AND o.ship_date IS NOT NULL AND o.account_id = ANY(${ctes.bind(target.ids)}::uuid[])
    )`;
    const where =
      set === "last-order"
        ? `f.ship_date = (SELECT MAX(x.ship_date) FROM flow x WHERE x.ship_date <= ${ctes.asOfSlot}::date)`
        : `f.dir = '${set === "sales-to" ? "to" : "through"}' AND ${windowSql("f.ship_date", scope.from, scope.to, ctes.bind)}`;
    const rows = asRows(
      await sql.query(
        `${ctes.text}, ${flow}
         SELECT o.id::text AS id, o.external_id AS hubspot_id,
                COALESCE(NULLIF(split_part(o.tags, ' | ', 1), ''), NULLIF(o.reference, ''), o.external_id) AS reference,
                a.name AS company, a.id::text AS company_id, f.ship_date::text AS ship_date, f.revenue, f.channel
         FROM flow f
         JOIN orders o ON o.id = f.order_id
         JOIN accounts a ON a.id = f.loc_id
         WHERE ${where}
         ORDER BY f.ship_date DESC, o.id`,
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
