import type { Sql } from "@/lib/db";
import { hubspotFetchWithRetry, hubspotObjectsUrl } from "@/lib/sources/hubspot-api";

/**
 * Self-distribution: a retailer with several stores where Leilo ships to one store and that store supplies the rest.
 * The marker is the HubSpot company property "Self-Distribution" (`self_distribution`), copied to
 * `accounts.self_distribution` by each HubSpot sync. HubSpot is only read.
 *
 * When any company in a chain has it, every store under the chain's parent is on the Retailer Map and the Find Us
 * list, with the chain's last order; a store with a blank HubSpot Type takes its parent's. The orders can sit on any store. Revenue stays on
 * the store that has the orders. Other pages still go by each location's own orders.
 */
const PAGE = 100;
/** For the whole read. The sync has other work to finish, and the marks from the last sync still hold. */
const TIME_LIMIT_MS = 15_000;
const ATTEMPTS = 2;

/** Reads the companies marked Yes and saves the marks. On a failed read nothing changes. */
export async function syncSelfDistribution(sql: Sql, organizationId: string, token: string) {
  const ids = await markedCompanies(token);
  await sql.query(
    `UPDATE accounts SET self_distribution = (external_id = ANY($2::text[]))
      WHERE organization_id = $1 AND source = 'hubspot' AND self_distribution <> (external_id = ANY($2::text[]))`,
    [organizationId, ids],
  );
  return ids.length;
}

async function markedCompanies(token: string) {
  const ids: string[] = [];
  let after: string | undefined;
  const signal = AbortSignal.timeout(TIME_LIMIT_MS);
  do {
    const response = await hubspotFetchWithRetry(hubspotObjectsUrl("companies", "/search"), {
      method: "POST",
      signal,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        filterGroups: [{ filters: [{ propertyName: "self_distribution", operator: "EQ", value: "true" }] }],
        properties: ["name"],
        limit: PAGE,
        after,
      }),
    }, ATTEMPTS);
    if (!response.ok) throw new Error(`HubSpot Self-Distribution could not be read (${response.status}).`);
    const body = (await response.json()) as { results?: { id: string }[]; paging?: { next?: { after?: string } } };
    if (!Array.isArray(body.results)) throw new Error("HubSpot Self-Distribution came back without a list.");
    ids.push(...body.results.map((row) => row.id));
    after = body.paging?.next?.after;
  } while (after);
  return ids;
}

/**
 * CTE `self_chain` (root_id): the chains with a marked company. Needs `tree` (id, root_id), as in `buildCtes`.
 */
export const SELF_CHAIN_CTE = `self_chain AS (
    SELECT DISTINCT t.root_id
    FROM tree t
    JOIN accounts m ON m.id = t.id
    WHERE m.self_distribution
  )`;
