import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { getSql, hasDatabase, publicError } from "@/lib/db";
import { loadDsdTerritoryMap as queryDsdTerritoryMap, type DsdTerritoryMapBundle } from "@/lib/dsd-territory-map";

/** Cached entry point. The query stays in the map module so client helpers do not import the cache. */
export async function loadDsdTerritoryMap(): Promise<DsdTerritoryMapBundle> {
  if (!hasDatabase() || !getSql()) return { state: "no-database" };
  try {
    return await cachedDsdTerritoryMap();
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedDsdTerritoryMap(): Promise<Extract<DsdTerritoryMapBundle, { state: "ready" }>> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const report = await queryDsdTerritoryMap();
  if (report.state !== "ready") {
    throw new Error(report.state === "error" ? report.message : "The database is not connected.");
  }
  return report;
}
