import type { Sql } from "@/lib/db";
import { hubspotTypeSql, storedStatusKeySql } from "@/lib/directory/sql";
import { hubspotIndustryCte } from "@/lib/sources/direct-model";
import {
  CENSUS_BATCH_PAUSE_MS,
  CENSUS_BATCH_SIZE,
  addressHash,
  batchAddressFor,
  postCensusBatch,
  type BatchAddress,
  type GeocodeResult,
} from "@/lib/geocode/census-batch";
import { accountRootSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { SELF_CHAIN_CTE } from "@/lib/sources/self-distribution";

type LocationRow = {
  id: string;
  address: string | null;
  region: string | null;
  postal_code: string | null;
  known_hash: string | null;
};

export type GeocodeRunStats = {
  locations: number;
  pending: number;
  attempted: number;
  matched: number;
  exact: number;
  approximate: number;
  tie: number;
  noMatch: number;
  noAddress: number;
  batches: number;
  remaining: number;
};

/**
 * Geocode locations whose street address is new or changed. A location is a company that appears on an order, or a
 * store of a self-distribution chain, which is on the Retailer Map without orders of its own.
 * Results go to location_geocodes only. Nothing is written to HubSpot.
 */
export async function geocodePendingLocations(
  sql: Sql,
  organizationId: string,
  options: { maxAddresses?: number; deadlineMs?: number; batchSize?: number } = {},
): Promise<GeocodeRunStats> {
  const maxAddresses = options.maxAddresses ?? Number.POSITIVE_INFINITY;
  const batchSize = Math.min(options.batchSize ?? CENSUS_BATCH_SIZE, 10_000);
  const deadline = options.deadlineMs ? Date.now() + options.deadlineMs : Number.POSITIVE_INFINITY;

  const rows = (await sql.query(
    `WITH ${accountRootsCte()},
     ${hubspotIndustryCte()},
     tree AS (
       SELECT a.id, ${accountRootSql("a")} AS root_id FROM accounts a WHERE a.organization_id = $1 AND a.source = 'hubspot'
     ),
     ${SELF_CHAIN_CTE}
     SELECT a.id::text AS id, a.address, a.region, a.postal_code, g.address_hash AS known_hash
       FROM accounts a
       LEFT JOIN location_geocodes g ON g.organization_id = a.organization_id AND g.account_id = a.id
       LEFT JOIN hubspot_industry h ON h.lookup_key = 'id:' || a.external_id
      WHERE a.organization_id = $1
        AND (EXISTS (SELECT 1 FROM orders o WHERE o.organization_id = a.organization_id AND o.account_id = a.id)
          OR a.id IN (SELECT t.id FROM tree t JOIN self_chain s ON s.root_id = t.root_id WHERE t.id <> t.root_id)
          -- On the Retailer Map by its HubSpot Type alone (retailer-map.ts), with or without orders.
          OR ${storedStatusKeySql(hubspotTypeSql("h", "a"))} IS NOT NULL)`,
    [organizationId],
  )) as LocationRow[];

  const stats: GeocodeRunStats = {
    locations: rows.length,
    pending: 0,
    attempted: 0,
    matched: 0,
    exact: 0,
    approximate: 0,
    tie: 0,
    noMatch: 0,
    noAddress: 0,
    batches: 0,
    remaining: 0,
  };

  const lookups: { accountId: string; hash: string; address: Omit<BatchAddress, "id"> }[] = [];
  const noAddress: GeocodeResult[] = [];
  for (const row of rows) {
    const address = batchAddressFor({ accountId: row.id, address: row.address, region: row.region, postalCode: row.postal_code });
    const hash = addressHash(address);
    if (row.known_hash === hash) continue;
    stats.pending += 1;
    if (!address) {
      noAddress.push({
        accountId: row.id,
        addressHash: hash,
        inputAddress: row.address,
        status: "no_address",
        quality: "none",
        matchedAddress: null,
        lat: null,
        lng: null,
      });
      continue;
    }
    lookups.push({ accountId: row.id, hash, address });
  }

  if (noAddress.length) {
    await saveResults(sql, organizationId, noAddress);
    stats.noAddress += noAddress.length;
  }

  const queue = lookups.slice(0, maxAddresses);
  for (let start = 0; start < queue.length; start += batchSize) {
    if (Date.now() >= deadline) break;
    const slice = queue.slice(start, start + batchSize);
    const byId = new Map(slice.map((item, index) => [String(start + index + 1), item]));
    const batch = slice.map((item, index) => ({ id: String(start + index + 1), ...item.address }));
    const response = await postCensusBatch(batch);
    stats.batches += 1;
    const answered = new Map(response.map((row) => [row.id, row]));
    const results: GeocodeResult[] = [];
    for (const [id, item] of byId) {
      const hit = answered.get(id);
      const inputAddress = [item.address.street, item.address.city, item.address.state, item.address.zip].filter(Boolean).join(", ");
      // A row the Census never answered stays unsaved so the next run retries it.
      if (!hit) continue;
      results.push({
        accountId: item.accountId,
        addressHash: item.hash,
        inputAddress,
        status: hit.status,
        quality: hit.quality,
        matchedAddress: hit.matchedAddress,
        lat: hit.lat,
        lng: hit.lng,
      });
    }
    await saveResults(sql, organizationId, results);
    for (const result of results) {
      stats.attempted += 1;
      if (result.status === "matched") {
        stats.matched += 1;
        if (result.quality === "exact") stats.exact += 1;
        else stats.approximate += 1;
      } else if (result.status === "tie") stats.tie += 1;
      else stats.noMatch += 1;
    }
    if (start + batchSize < queue.length) await new Promise((resolve) => setTimeout(resolve, CENSUS_BATCH_PAUSE_MS));
  }
  stats.remaining = Math.max(0, lookups.length - stats.attempted);
  return stats;
}

async function saveResults(sql: Sql, organizationId: string, results: GeocodeResult[]) {
  const chunk = 400;
  for (let start = 0; start < results.length; start += chunk) {
    const part = results.slice(start, start + chunk);
    if (!part.length) continue;
    const values: unknown[] = [organizationId];
    const tuples = part.map((r) => {
      const base = values.length;
      values.push(r.accountId, r.addressHash, r.inputAddress, r.status, r.quality, r.matchedAddress, r.lat, r.lng);
      return `($1, $${base + 1}::uuid, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}, $${base + 7}, $${base + 8}, now())`;
    });
    await sql.query(
      `INSERT INTO location_geocodes
         (organization_id, account_id, address_hash, input_address, status, quality, matched_address, lat, lng, geocoded_at)
       VALUES ${tuples.join(",")}
       ON CONFLICT (organization_id, account_id) DO UPDATE SET
         address_hash = EXCLUDED.address_hash, input_address = EXCLUDED.input_address, status = EXCLUDED.status,
         quality = EXCLUDED.quality, matched_address = EXCLUDED.matched_address, lat = EXCLUDED.lat, lng = EXCLUDED.lng,
         geocoded_at = now()`,
      values,
    );
  }
}

export type GeocodeSummary = {
  locations: number;
  geocoded: number;
  matched: number;
  exact: number;
  approximate: number;
  tie: number;
  noMatch: number;
  noAddress: number;
  notYetRun: number;
  matchRatePct: number | null;
};

/** Current state of geocoding across all locations. Match rate counts only locations Census was asked about. */
export async function geocodeSummary(sql: Sql, organizationId: string): Promise<GeocodeSummary> {
  const [row] = (await sql.query(
    `WITH loc AS (
       SELECT a.id FROM accounts a
        WHERE a.organization_id = $1
          AND EXISTS (SELECT 1 FROM orders o WHERE o.organization_id = a.organization_id AND o.account_id = a.id)
     )
     SELECT COUNT(*)::int AS locations,
            COUNT(g.account_id)::int AS geocoded,
            COUNT(*) FILTER (WHERE g.status = 'matched')::int AS matched,
            COUNT(*) FILTER (WHERE g.status = 'matched' AND g.quality = 'exact')::int AS exact,
            COUNT(*) FILTER (WHERE g.status = 'matched' AND g.quality = 'approximate')::int AS approximate,
            COUNT(*) FILTER (WHERE g.status = 'tie')::int AS tie,
            COUNT(*) FILTER (WHERE g.status = 'no_match')::int AS no_match,
            COUNT(*) FILTER (WHERE g.status = 'no_address')::int AS no_address
       FROM loc LEFT JOIN location_geocodes g ON g.organization_id = $1 AND g.account_id = loc.id`,
    [organizationId],
  )) as Record<string, number>[];
  const asked = row.matched + row.tie + row.no_match;
  return {
    locations: row.locations,
    geocoded: row.geocoded,
    matched: row.matched,
    exact: row.exact,
    approximate: row.approximate,
    tie: row.tie,
    noMatch: row.no_match,
    noAddress: row.no_address,
    notYetRun: row.locations - row.geocoded,
    matchRatePct: asked > 0 ? (row.matched / asked) * 100 : null,
  };
}
