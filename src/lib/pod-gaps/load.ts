import { cacheLife, cacheTag } from "next/cache";
import { NEW_CUSTOMER_EXCLUDED_INDUSTRIES } from "@/config/new-customers";
import { ACTIVE_STATUS, CAN_PRODUCT_TYPE, POD_TYPES, PRODUCT_PODS } from "@/config/sku-pods";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError, type Sql } from "@/lib/db";
import { asRows, blank, dateOnly, num, str } from "@/lib/directory/db-access";
import { parseDirectoryScope } from "@/lib/directory/params";
import { buildCtes } from "@/lib/directory/sql";
import { DIRECTORY_STATUSES, type DirectoryStatus } from "@/lib/directory/types";
import { packJson, unpackJson } from "@/lib/packed-json";
import {
  GAP_CHANNELS,
  type FlavorKind,
  type GapChannel,
  type GapItem,
  type GapKind,
  type GapBase,
  type GapLocationInput,
  type GapSnapshot,
} from "@/lib/pod-gaps/model";
import { appliedFitState } from "@/lib/product-fit/load";
import { canonicalFitConfig, fitTable, type FitConfig } from "@/lib/product-fit/model";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { addDays } from "@/lib/sources/sales-overview-model";

/** The crosswalk's Product Type for Kava powder SKUs (drink mixes and plain powder). */
const POWDER_PRODUCT_TYPE = "Kava Powders";

export type GapResult =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | { state: "ready"; data: GapSnapshot };

/**
 * Distributors and sub-distributors are not retail locations: left out of POD Gaps by Industry Type, using the
 * Industry Type list New Customers uses (New Customers also leaves out DSD partners by company ID).
 */
const EXCLUDED_INDUSTRIES = new Set(NEW_CUSTOMER_EXCLUDED_INDUSTRIES.map((value) => value.toLowerCase()));

/** True for a distributor Industry Type, which POD Gaps leaves out. */
export function isGapExcludedIndustry(industry: string | null | undefined) {
  return EXCLUDED_INDUSTRIES.has((industry ?? "").trim().toLowerCase());
}

/**
 * Every location's POD gaps nationwide, as of `today` (Pacific), with the Product Fit table that decides which
 * never-ordered types are product opportunities. The locations are built once per data version in the shared cache;
 * the fit table once per data version and applied rules, so "Recalculate now" does not rerun the big query.
 * `applied` is for the refresh after a sync, which reads the rules straight from the database.
 */
export async function loadPodGaps(today: string, applied?: FitConfig): Promise<GapResult> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    // The rules and the big snapshot load together; the small fit table is built from both.
    const [base, config] = await Promise.all([
      dataGeneration().then((generation) => cachedGapsFor(generation, today)),
      applied ?? appliedFitState(),
    ]);
    const key = canonicalFitConfig(config);
    const fit = await dataGeneration().then((generation) => cachedFitFor(generation, today, key));
    return { state: "ready", data: { ...unpackJson(base), fit } };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedFitFor(generation: number, today: string, config: FitConfig) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const base: GapBase = unpackJson(await cachedGapsFor(generation, today));
  return fitTable(base.locations, today, config);
}

async function cachedGapsFor(generation: number, today: string) {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return packJson(await queryPodGaps(sql, await leiloOrganizationId(sql), today));
}

export async function queryPodGaps(sql: Sql, organizationId: string, today: string): Promise<GapBase> {
  // All time and nationwide: the page filters by region. Status and the 90 days are as of today.
  const { scope } = parseDirectoryScope({ range: "all" }, new Date(`${today}T20:00:00Z`));
  const ctes = buildCtes({ organizationId, scope: { ...scope, asOf: today, today }, allPodDates: true });
  const t12 = ctes.bind(addDays(today, -365));
  const asOf = ctes.asOfSlot;
  const flavorParams: unknown[] = [organizationId];
  const [rows, flavorRows] = await Promise.all([
    sql.query(
      `${ctes.text},
       active_flavor AS (
         SELECT DISTINCT s.pod_type, f AS flavor
         FROM sku_crosswalk_skus s CROSS JOIN LATERAL unnest(s.pod_flavors) f
         WHERE s.organization_id = $1 AND s.status = '${ACTIVE_STATUS}' AND s.pod_type IS NOT NULL
       ),
       -- What each line counts toward. Flavors must be Active on the sheet. A line with no flavor counts toward its
       -- product type: Kava extract and flakes always (their POD rule), cans and powder only from an Active SKU.
       gap_line AS (
         SELECT pl.loc_id, pl.ship_date,
                CASE
                  WHEN pl.flavor IS NOT NULL THEN CASE WHEN pl.pod_type = '${POD_TYPES.drinkMix}' THEN 'powder' ELSE 'can' END
                  WHEN pl.product_type = '${PRODUCT_PODS.extract}' THEN 'extract'
                  WHEN pl.product_type = '${PRODUCT_PODS.flakes}' THEN 'flakes'
                  WHEN s.status = '${ACTIVE_STATUS}' AND pl.product_type = '${CAN_PRODUCT_TYPE}' THEN 'can'
                  WHEN s.status = '${ACTIVE_STATUS}' AND pl.product_type = '${POWDER_PRODUCT_TYPE}' THEN 'powder'
                END AS kind,
                COALESCE(af.flavor, '') AS item,
                (pl.flavor IS NULL OR af.flavor IS NOT NULL) AS counts
         FROM pod_line pl
         JOIN sku_crosswalk_skus s ON s.organization_id = $1 AND s.master_sku = pl.master_sku
         LEFT JOIN active_flavor af ON af.pod_type = pl.pod_type AND af.flavor = pl.flavor
         WHERE pl.ship_date <= ${asOf}::date
       ),
       gap_item AS (
         SELECT loc_id, json_agg(json_build_array(kind, item, last) ORDER BY kind, item) AS items
         FROM (
           SELECT loc_id, kind, item, MAX(ship_date)::text AS last
           FROM gap_line WHERE kind IS NOT NULL AND counts
           GROUP BY 1, 2, 3
         ) x
         GROUP BY loc_id
       ),
       rev AS (
         SELECT loc_id, COALESCE(SUM(revenue) FILTER (WHERE ship_date > ${t12}::date AND ship_date <= ${asOf}::date), 0) AS revenue_12m
         FROM paid GROUP BY loc_id
       )
       SELECT lr.id::text, lr.name, lr.account_id::text, lr.account_name, lr.has_parent_account, lr.owner, lr.industry,
              lr.state, lr.status, lr.keys, lr.last_order, rv.revenue_12m, COALESCE(gi.items, '[]'::json) AS items,
              (SELECT json_object_agg(channel, newest)
                 FROM (SELECT channel, MAX(ship_date)::text AS newest FROM paid WHERE ship_date <= ${asOf}::date GROUP BY 1) c) AS loaded
       FROM loc_rows lr
       LEFT JOIN gap_item gi ON gi.loc_id = lr.id
       LEFT JOIN rev rv ON rv.loc_id = lr.id`,
      ctes.params,
    ),
    sql.query(
      `SELECT s.pod_type, f.flavor, MIN(s.position * 100 + f.n) AS rank
       FROM sku_crosswalk_skus s
       CROSS JOIN LATERAL unnest(s.pod_flavors) WITH ORDINALITY AS f(flavor, n)
       WHERE s.organization_id = $1 AND s.status = '${ACTIVE_STATUS}' AND s.pod_type IS NOT NULL
       GROUP BY 1, 2
       ORDER BY CASE WHEN s.pod_type = '${POD_TYPES.can}' THEN 0 ELSE 1 END, 3, 2`,
      flavorParams,
    ),
  ]);
  const flavors = asRows(flavorRows).map((row) => ({
    kind: (str(row.pod_type) === POD_TYPES.drinkMix ? "powder" : "can") as FlavorKind,
    flavor: str(row.flavor),
  }));
  const list = asRows(rows);
  const loaded = (list[0]?.loaded ?? {}) as Record<string, string>;
  return {
    asOf: today,
    flavors,
    locations: list.map(locationRow).filter((location) => !isGapExcludedIndustry(location.industry)),
    loadedThrough: GAP_CHANNELS.flatMap((channel) => (loaded[channel] ? [{ channel, date: loaded[channel] }] : [])),
  };
}

function locationRow(row: Record<string, unknown>): GapLocationInput {
  const keys = (Array.isArray(row.keys) ? row.keys : []).map(String);
  const status = str(row.status);
  const items = (Array.isArray(row.items) ? row.items : []) as [string, string, string][];
  return {
    id: str(row.id),
    name: str(row.name) || "Unnamed location",
    accountId: str(row.account_id),
    accountName: str(row.account_name) || "Unnamed account",
    hasParent: row.has_parent_account === true,
    owner: blank(row.owner),
    industry: blank(row.industry),
    state: blank(row.state),
    status: (DIRECTORY_STATUSES as readonly string[]).includes(status) ? (status as DirectoryStatus) : null,
    channels: GAP_CHANNELS.filter((channel) => keys.includes(channel.toLowerCase())) as GapChannel[],
    partners: keys.filter((key) => key.startsWith("dsd:")).map((key) => key.slice(4)),
    lastOrder: dateOnly(row.last_order),
    revenue12m: num(row.revenue_12m),
    items: items.map(([kind, item, last]): GapItem => ({ kind: kind as GapKind, item, last })),
  };
}
