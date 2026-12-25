import { cacheLife, cacheTag } from "next/cache";
import { dataGeneration } from "@/lib/data-generation";
import { ensureSchema, getSql, hasDatabase, leiloOrganizationId, publicError } from "@/lib/db";
import { queryRetailerMap, type RetailerMapData } from "@/lib/retailer-map";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";

export type RetailerMapBundle =
  | { state: "no-database" }
  | { state: "error"; message: string }
  | ({ state: "ready" } & RetailerMapData);

/** Retailer Map doors for `today` (YYYY-MM-DD, the app day from todayIso), shared and keyed by data version. */
export async function loadRetailerMap(today: string): Promise<RetailerMapBundle> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return { state: "ready", ...(await cachedRetailerMap(today)) };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedRetailerMap(today: string) {
  return dataGeneration().then((generation) => cachedRetailerMapFor(generation, today));
}

export async function cachedRetailerMapFor(generation: number, today: string): Promise<RetailerMapData> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const sql = getSql();
  if (!sql) throw new Error("The database is not connected.");
  await ensureSchema();
  return queryRetailerMap(sql, await leiloOrganizationId(sql), today);
}
