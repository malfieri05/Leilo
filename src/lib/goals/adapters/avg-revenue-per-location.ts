import type { Sql } from "@/lib/db";
import { asRows, num } from "@/lib/directory/db-access";
import { hubspotRetailerPaidSql } from "@/lib/sources/hubspot-sales-segment";
import { addDays } from "@/lib/sources/sales-overview-model";
import { excludeDistributorAccountSql } from "@/lib/sources/sales-to-registry";

/**
 * Average revenue per location for the Goals page.
 *
 * ADAPTER: agent 1's shared `avgRevenuePerLocation()` replaces the body of this function when the branches merge. Keep
 * the name, the input and the four fields returned; nothing else on the Goals page needs to change.
 *
 * Today's logic: paid retailer revenue in the 12 months to `asOf` ÷ the locations with a paid order in them, which is
 * how the Accounts tables divide revenue by locations. Established stores first ordered at least 12 months before.
 */
export type AvgRevenuePerLocation = {
  all: number | null;
  established: number | null;
  locations: number;
  establishedLocations: number;
};

export async function goalAvgRevenuePerLocation(input: { sql: Sql; organizationId: string; asOf: string }): Promise<AvgRevenuePerLocation> {
  const { sql, organizationId, asOf } = input;
  const yearAgo = addDays(asOf, -365);
  const [row] = asRows(
    await sql.query(
      `WITH loc AS (
         SELECT o.account_id, MIN(o.ship_date) FILTER (WHERE o.revenue > 0) AS first_order,
                SUM(o.revenue) FILTER (WHERE o.ship_date > $3::date) AS revenue,
                COUNT(*) FILTER (WHERE o.ship_date > $3::date AND o.revenue > 0) AS orders
         FROM orders o
         JOIN accounts a ON a.id = o.account_id
         WHERE o.organization_id = $1 AND o.ship_date <= $2::date AND ${hubspotRetailerPaidSql("o")} ${excludeDistributorAccountSql("a")}
         GROUP BY 1
       )
       SELECT COUNT(*)::int AS locations, SUM(revenue) AS revenue,
              COUNT(*) FILTER (WHERE first_order <= $3::date)::int AS established_locations,
              SUM(revenue) FILTER (WHERE first_order <= $3::date) AS established_revenue
       FROM loc WHERE orders > 0`,
      [organizationId, asOf, yearAgo],
    ),
  );
  const locations = num(row?.locations);
  const establishedLocations = num(row?.established_locations);
  return {
    all: locations ? num(row?.revenue) / locations : null,
    established: establishedLocations ? num(row?.established_revenue) / establishedLocations : null,
    locations,
    establishedLocations,
  };
}
