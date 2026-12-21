import type { Sql } from "@/lib/db";

export type ParentPeer = {
  id: string;
  externalId: string;
  name: string;
};

export type ParentChild = {
  id: string;
  externalId: string;
  parentExternalId: string | null;
  chainName: string | null;
};

/** One-hop parent id. A self link, a missing parent, or an ambiguous chain name stays null. */
export function linkParentAccountId(child: ParentChild, peers: ParentPeer[]): string | null {
  const parentExternalId = child.parentExternalId?.trim() || null;
  if (parentExternalId) {
    if (parentExternalId === child.externalId) return null;
    const parent = peers.find((peer) => peer.externalId === parentExternalId && peer.id !== child.id);
    return parent?.id ?? null;
  }
  const chain = child.chainName?.trim();
  if (!chain) return null;
  const matches = peers.filter(
    (peer) => peer.id !== child.id && peer.name.trim().toLowerCase() === chain.toLowerCase(),
  );
  return matches.length === 1 ? matches[0]?.id ?? null : null;
}

/** Text key shared by SQL rollups and {@link rollupLeaders}. */
export function accountRollupKey(row: {
  id: string;
  parentAccountId: string | null;
  chainName: string | null;
}) {
  if (row.parentAccountId) return `id:${row.parentAccountId}`;
  const chain = row.chainName?.trim();
  if (chain) return `chain:${chain.toLowerCase()}`;
  return `id:${row.id}`;
}

/**
 * Chain parent of every company that has a parent, worked out once for the whole query. Same walk and limits as the
 * `account_root_id` function in the schema, which runs again for every row it is called on.
 *
 * Start the query with `WITH ${accountRootsCte()}`; {@link accountRootSql} and {@link accountRollupKeySql} read it. It is
 * one JSON value (company id to parent id), not a table to join: Postgres cannot guess the size of a recursive table,
 * and its wrong guess led to plans several times slower.
 */
export function accountRootsCte() {
  return `account_roots AS MATERIALIZED (
         WITH RECURSIVE chain AS (
           SELECT start.id AS start_id, start.id, start.parent_account_id, 0 AS n, ARRAY[start.id] AS path
           FROM accounts AS start
           WHERE start.parent_account_id IS NOT NULL
           UNION ALL
           SELECT chain.start_id, up.id, up.parent_account_id, chain.n + 1, chain.path || up.id
           FROM accounts AS up
           JOIN chain ON up.id = chain.parent_account_id
           WHERE chain.n < 8 AND NOT up.id = ANY (chain.path)
         )
         SELECT jsonb_object_agg(start_id, root_id) AS roots
         FROM (SELECT DISTINCT ON (start_id) start_id, id AS root_id FROM chain ORDER BY start_id, n DESC) roots
       )`;
}

/** The chain parent's id, or the company's own id when it has none. Needs {@link accountRootsCte}. */
export function accountRootSql(alias = "a") {
  return `COALESCE(((SELECT roots FROM account_roots) ->> ${alias}.id::text)::uuid, ${alias}.id)`;
}

/** Postgres expression. `alias` is the location (order company). Needs {@link accountRootsCte}. */
export function accountRollupKeySql(alias = "a") {
  const root = accountRootSql(alias);
  return `CASE
    WHEN ${root} IS DISTINCT FROM ${alias}.id THEN 'id:' || ${root}::text
    WHEN NULLIF(btrim(${alias}.chain_name), '') IS NOT NULL THEN 'chain:' || lower(btrim(${alias}.chain_name))
    ELSE 'id:' || ${alias}.id::text
  END`;
}

/**
 * Join the chain parent. Needs {@link accountRootsCte}. A company with no parent does not match, so the name stays
 * the chain or the store.
 */
export function accountRootJoinSql(alias = "a", parentAlias = "parent") {
  return `LEFT JOIN accounts ${parentAlias} ON ${parentAlias}.id = ${accountRootSql(alias)} AND ${parentAlias}.id <> ${alias}.id`;
}

export type RollupLocation = {
  id: string;
  name: string;
  parentAccountId: string | null;
  parentName: string | null;
  chainName: string | null;
  industryType: string | null;
  parentIndustryType: string | null;
  revenue: number;
  skus: string[];
  city: string | null;
  state: string | null;
  postalCode: string | null;
};

export type RollupLeader = {
  name: string;
  city: string | null;
  state: string | null;
  revenue: number;
  skuCount: number;
  industryType: string | null;
  locationCount: number;
  postalCode: string | null;
};

/** Same grain as the leaderboard SQL: location is the order company; account rolls to the parent. */
export function rollupLeaders(rows: RollupLocation[], grain: "location" | "account"): RollupLeader[] {
  const selling = rows.filter((row) => row.revenue > 0);
  if (grain === "location") {
    return selling
      .map((row) => ({
        name: row.name,
        city: row.city,
        state: row.state,
        revenue: row.revenue,
        skuCount: distinctSkus(row.skus),
        industryType: row.industryType,
        locationCount: 1,
        postalCode: row.postalCode,
      }))
      .sort(byRevenue);
  }

  const groups = new Map<string, RollupLeader & { skuSet: Set<string> }>();
  for (const row of selling) {
    const key = accountRollupKey(row);
    const current = groups.get(key) ?? {
      name: row.parentName?.trim() || row.chainName?.trim() || row.name,
      city: null,
      state: null,
      revenue: 0,
      skuCount: 0,
      industryType: row.parentIndustryType?.trim() || row.industryType,
      locationCount: 0,
      postalCode: null,
      skuSet: new Set<string>(),
    };
    current.revenue += row.revenue;
    current.locationCount += 1;
    for (const sku of row.skus) {
      const trimmed = sku.trim();
      if (trimmed) current.skuSet.add(trimmed);
    }
    if (!current.industryType && row.industryType) current.industryType = row.industryType;
    groups.set(key, current);
  }
  return [...groups.values()]
    .map((row) => ({
      name: row.name,
      city: null,
      state: null,
      revenue: row.revenue,
      skuCount: row.skuSet.size,
      industryType: row.industryType,
      locationCount: row.locationCount,
      postalCode: null,
    }))
    .sort(byRevenue);
}

export const parentExternalLinkSql = `UPDATE accounts AS child
     SET parent_account_id = parent.id
     FROM accounts AS parent
     WHERE child.organization_id = $1
       AND child.source = 'hubspot'
       AND parent.organization_id = child.organization_id
       AND parent.source = child.source
       AND child.parent_external_id IS NOT NULL
       AND child.parent_external_id = parent.external_id
       AND child.id <> parent.id`;

export const parentExternalClearSql = `UPDATE accounts AS child
     SET parent_account_id = NULL
     WHERE child.organization_id = $1
       AND child.source = 'hubspot'
       AND child.parent_external_id IS NOT NULL
       AND (
         child.parent_external_id = child.external_id
         OR NOT EXISTS (
           SELECT 1 FROM accounts AS parent
           WHERE parent.organization_id = child.organization_id
             AND parent.source = child.source
             AND parent.external_id = child.parent_external_id
             AND parent.id <> child.id
         )
       )`;

export const chainNameLinkSql = `UPDATE accounts AS child
     SET parent_account_id = picked.parent_id
     FROM (
       SELECT child.id AS child_id,
              (array_agg(parent.id ORDER BY parent.id))[1] AS parent_id,
              COUNT(*)::int AS matches
       FROM accounts AS child
       JOIN accounts AS parent
         ON parent.organization_id = child.organization_id
        AND parent.source = child.source
        AND parent.id <> child.id
        AND lower(btrim(parent.name)) = lower(btrim(child.chain_name))
       WHERE child.organization_id = $1
         AND child.source = 'hubspot'
         AND child.parent_external_id IS NULL
         AND NULLIF(btrim(child.chain_name), '') IS NOT NULL
       GROUP BY child.id
     ) AS picked
     WHERE child.id = picked.child_id
       AND picked.matches = 1`;

export const chainNameClearSql = `UPDATE accounts AS child
     SET parent_account_id = NULL
     WHERE child.organization_id = $1
       AND child.source = 'hubspot'
       AND child.parent_external_id IS NULL
       AND (
         NULLIF(btrim(child.chain_name), '') IS NULL
         OR NOT EXISTS (
           SELECT 1
           FROM accounts AS parent
           WHERE parent.organization_id = child.organization_id
             AND parent.source = child.source
             AND parent.id <> child.id
             AND lower(btrim(parent.name)) = lower(btrim(child.chain_name))
           HAVING COUNT(*) = 1
         )
       )`;

/** Link HubSpot children to a parent company id. One hop. Does not move orders. */
export async function resolveHubSpotAccountParents(sql: Sql, organizationId: string) {
  await sql.query(parentExternalLinkSql, [organizationId]);
  await sql.query(parentExternalClearSql, [organizationId]);
  await sql.query(chainNameLinkSql, [organizationId]);
  await sql.query(chainNameClearSql, [organizationId]);
}

function distinctSkus(skus: string[]) {
  return new Set(skus.map((sku) => sku.trim()).filter(Boolean)).size;
}

function byRevenue(left: RollupLeader, right: RollupLeader) {
  return right.revenue - left.revenue || left.name.localeCompare(right.name);
}
