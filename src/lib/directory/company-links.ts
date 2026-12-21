import type { Sql } from "@/lib/db";
import { asRows, str } from "@/lib/directory/db-access";
import { distributorHref, locationHref } from "@/lib/directory/links";
import { isUuid } from "@/lib/directory/params";
import { hubspotTypeSql } from "@/lib/directory/sql";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";

/** HubSpot Types that put a company on the Distributors page (see `loadDistributors`). */
const DISTRIBUTOR_TYPES = ["active distributor", "past distributor", "prospect distributor"];

/**
 * The page each company opens: its distributor page when its HubSpot Type is a distributor type, otherwise its
 * location page (every HubSpot company an order is attached to is a location).
 */
export async function companyHrefs(sql: Sql, organizationId: string, ids: Iterable<string | null | undefined>) {
  const unique = [...new Set([...ids].filter((id): id is string => isUuid(id)))];
  const hrefs = new Map<string, string>();
  if (!unique.length) return hrefs;
  const rows = asRows(
    await sql.query(
      `WITH ${hubspotIndustryCte()}
       SELECT a.id::text AS id,
              lower(btrim(COALESCE(${hubspotTypeSql("h", "a")}, ''))) = ANY($3::text[]) AS distributor
       FROM accounts a
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
       WHERE a.organization_id = $1 AND a.id = ANY($2::uuid[])`,
      [organizationId, unique, DISTRIBUTOR_TYPES],
    ),
  );
  for (const row of rows) {
    const id = str(row.id);
    hrefs.set(id, row.distributor === true ? distributorHref(id) : locationHref(id));
  }
  return hrefs;
}
