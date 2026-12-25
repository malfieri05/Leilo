import type { Sql } from "@/lib/db";
import { asRows, escapeLike, num, str, withDirectoryDb } from "@/lib/directory/db-access";
import { loadReorderSnapshot } from "@/lib/reorder/load";
import { overdueIds } from "@/lib/reorder/model";
import { todayIso } from "@/lib/sources/sales-overview-model";
import { toAccountRow, toLocationRow } from "@/lib/directory/rows";
import { buildCtes } from "@/lib/directory/sql";
import {
  DIRECTORY_STATUSES,
  type AccountRow,
  type DirectoryFilters,
  type DirectoryLevel,
  type DirectoryScope,
  type ListPage,
  type Loaded,
  type LocationRow,
  type StatusCounts,
} from "@/lib/directory/types";

type Input = { scope: DirectoryScope; filters: DirectoryFilters };

/** Every account that has ordered, with the filters applied. Accounts roll their locations up by chain root. */
export function getAccounts(input: Input): Promise<Loaded<ListPage<AccountRow>>> {
  return withDirectoryDb(async (sql, organizationId) => ({
    state: "ready",
    data: await runList(sql, organizationId, "accounts", input, toAccountRow),
  }));
}

/** Every location that has ordered, with the filters applied. */
export function getLocations(input: Input): Promise<Loaded<ListPage<LocationRow>>> {
  return withDirectoryDb(async (sql, organizationId) => ({
    state: "ready",
    data: await runList(sql, organizationId, "locations", input, toLocationRow),
  }));
}

const STATUS_ORDER = `CASE status WHEN 'key' THEN 1 WHEN 'mature' THEN 2 WHEN 'new' THEN 3 WHEN 'at-risk' THEN 4 WHEN 'past' THEN 5 END`;

/** Too-early run rates (under 60 days) sort after the counted ones either way, like a blank. */
const RUN_RATE_SORT = "CASE WHEN rr_too_early THEN NULL ELSE rr_monthly END";

const SORTS: Record<DirectoryLevel, Record<string, string>> = {
  accounts: {
    name: "lower(name)",
    industry: "lower(industry)",
    status: STATUS_ORDER,
    locations: "total_locations",
    penetration: "penetration",
    lastOrder: "last_order",
    revenue: "period_revenue",
    runRate: RUN_RATE_SORT,
    change: "change_pct",
    skus: "skus",
    mixPods: "mix_pods",
    extractPods: "extract_pods",
    flakesPods: "flakes_pods",
  },
  locations: {
    name: "lower(name)",
    account: "lower(account_name)",
    industry: "lower(industry)",
    status: STATUS_ORDER,
    state: "state",
    lastOrder: "last_order",
    revenue: "period_revenue",
    runRate: RUN_RATE_SORT,
    change: "change_pct",
    skus: "skus",
    mixPods: "mix_pods",
    extractPods: "extract_pods",
    flakesPods: "flakes_pods",
  },
};

async function runList<Row>(
  sql: Sql,
  organizationId: string,
  level: DirectoryLevel,
  { scope, filters }: Input,
  mapRow: (row: Record<string, unknown>) => Row,
): Promise<ListPage<Row>> {
  const ctes = buildCtes({ organizationId, scope, rootId: null, locationId: null });
  const { bind, asOfSlot } = ctes;
  const source = level === "accounts" ? "acct_rows" : "loc_rows";
  const conditions: string[] = [];

  if (filters.q) {
    const slot = bind(`%${escapeLike(filters.q.toLowerCase())}%`);
    conditions.push(
      level === "accounts"
        ? `lower(name) LIKE ${slot}`
        : `(lower(name) LIKE ${slot} OR lower(account_name) LIKE ${slot} OR lower(COALESCE(address, '')) LIKE ${slot})`,
    );
  }
  if (filters.industry.length) {
    conditions.push(`COALESCE(industry, 'Needs a type') = ANY(${bind(filters.industry)}::text[])`);
  }
  if (filters.through.length) {
    const keys = filters.through.map((key) =>
      ["direct", "kehe", "unfi", "dsd"].includes(key) || key.startsWith("dsd:") ? key : `dsd:${key}`,
    );
    conditions.push(`keys && ${bind(keys)}::text[]`);
  }
  if (filters.state) {
    conditions.push(level === "accounts" ? `${bind(filters.state)} = ANY(states)` : `state = ${bind(filters.state)}`);
  }
  if (filters.owner) conditions.push(`owner = ${bind(filters.owner)}`);
  if (filters.lastOrderWithin) {
    conditions.push(`last_order IS NOT NULL AND (${asOfSlot}::date - last_order) <= ${Number(filters.lastOrderWithin)}`);
  }
  if (filters.lastOrderFrom) {
    conditions.push(`last_order IS NOT NULL AND last_order >= ${bind(filters.lastOrderFrom)}::date`);
  }
  if (filters.lastOrderTo) {
    conditions.push(`last_order IS NOT NULL AND last_order <= ${bind(filters.lastOrderTo)}::date`);
  }
  if (level === "accounts" && filters.structure) {
    conditions.push(filters.structure === "multi" ? `total_locations > 1` : `total_locations <= 1`);
  }
  if (level === "locations" && filters.accountId) {
    conditions.push(`account_id = ${bind(filters.accountId)}::uuid`);
  }
  if (filters.overdue) {
    // Overdue is always as of today, whatever period the list is on.
    const radar = await loadReorderSnapshot(todayIso());
    if (radar.state !== "ready") throw new Error("The overdue locations could not be loaded. Try again.");
    conditions.push(`id = ANY(${bind(overdueIds(radar.data)[level])}::uuid[])`);
  }

  const statusCondition = filters.status.length ? `status = ANY(${bind(filters.status)}::text[])` : "TRUE";
  const sortExpr = SORTS[level][filters.sort] ?? "period_revenue";
  const direction = filters.dir === "asc" ? "ASC" : "DESC";
  const offset = (filters.page - 1) * filters.pageSize;
  const stateOptions =
    level === "accounts"
      ? `SELECT DISTINCT unnest(states) AS v FROM base`
      : `SELECT DISTINCT state AS v FROM base WHERE state IS NOT NULL`;

  const text = `${ctes.text},
  base AS (
    SELECT x.*,
           CASE WHEN x.prior_revenue > 0 THEN (x.period_revenue - x.prior_revenue) / x.prior_revenue * 100 END AS change_pct
           ${level === "accounts" ? ", CASE WHEN x.total_locations > 0 THEN LEAST(1.0, x.ordering_locations::numeric / x.total_locations) END AS penetration" : ""}
    FROM ${source} x
  ),
  filtered AS (
    SELECT * FROM base ${conditions.length ? `WHERE ${conditions.join("\n      AND ")}` : ""}
  ),
  ranked AS (
    SELECT f.*, ROW_NUMBER() OVER (ORDER BY ${sortExpr} ${direction} NULLS LAST, lower(f.name), f.id) AS ord
    FROM filtered f
    WHERE ${statusCondition}
  )
  SELECT json_build_object(
    'rows', (SELECT COALESCE(json_agg(row_to_json(r) ORDER BY r.ord), '[]'::json)
             FROM ranked r WHERE r.ord > ${offset} AND r.ord <= ${offset + filters.pageSize}),
    'total', (SELECT COUNT(*) FROM ranked),
    'statusCounts', (SELECT COALESCE(json_object_agg(s, n), '{}'::json)
                     FROM (SELECT COALESCE(status, 'none') AS s, COUNT(*) AS n FROM filtered GROUP BY 1) z),
    'universe', json_build_object('accounts', (SELECT COUNT(*) FROM acct), 'locations', (SELECT COUNT(*) FROM loc)),
    'industryOptions', (SELECT COALESCE(json_agg(v ORDER BY v), '[]'::json)
                        FROM (SELECT DISTINCT COALESCE(industry, 'Needs a type') AS v FROM base) z),
    'stateOptions', (SELECT COALESCE(json_agg(v ORDER BY v), '[]'::json) FROM (${stateOptions}) z),
    'ownerOptions', (SELECT COALESCE(json_agg(v ORDER BY v), '[]'::json)
                     FROM (SELECT DISTINCT owner AS v FROM base WHERE owner IS NOT NULL) z)
  ) AS result`;

  const result = asRows(await sql.query(text, ctes.params))[0]?.result as Record<string, unknown> | undefined;
  const rows = asRows(result?.rows).map(mapRow);
  const counts = (result?.statusCounts ?? {}) as Record<string, unknown>;
  const statusCounts = Object.fromEntries(
    [...DIRECTORY_STATUSES, "none"].map((key) => [key, num(counts[key])]),
  ) as StatusCounts;
  const universe = (result?.universe ?? {}) as Record<string, unknown>;
  return {
    rows,
    total: num(result?.total),
    page: filters.page,
    pageSize: filters.pageSize,
    statusCounts,
    universe: { accounts: num(universe.accounts), locations: num(universe.locations) },
    scope,
    filters,
    industryOptions: stringList(result?.industryOptions),
    stateOptions: stringList(result?.stateOptions),
    ownerOptions: stringList(result?.ownerOptions),
  };
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.map(str).filter(Boolean) : [];
}
