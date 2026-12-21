import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { getSql, hasDatabase, publicError } from "@/lib/db";
import { packJson, unpackJson, type Packed } from "@/lib/packed-json";
import { buildSearchIndex, searchIndex, type SearchIndex } from "@/lib/search/global-search";
import type { SearchResult } from "@/lib/search/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

/**
 * Global search over a cached index. The index is built once per day (its key) and again after each sync,
 * which clears the shared sales results.
 */
export async function runGlobalSearch(query: string): Promise<SearchResult> {
  if (!hasDatabase() || !getSql()) return { ok: false, query, message: "The database is not connected." };
  try {
    return searchIndex(unpackJson(await cachedSearchIndex(todayIso())), query);
  } catch (error) {
    return { ok: false, query, message: publicError(error) };
  }
}

/** Builds the day's search index if it is not saved yet. */
export async function warmSearchIndex(): Promise<{ state: "ready" } | { state: "error"; message: string }> {
  if (!hasDatabase() || !getSql()) return { state: "error", message: "The database is not connected." };
  try {
    await cachedSearchIndex(todayIso());
    return { state: "ready" };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

async function cachedSearchIndex(day: string): Promise<Packed<SearchIndex>> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  const index = await buildSearchIndex(new Date(`${day}T12:00:00`));
  if (index.state !== "ready") {
    throw new Error(index.state === "error" ? index.message : "The database is not connected.");
  }
  return packJson(index.data);
}
