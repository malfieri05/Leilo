import { cacheLife, cacheTag } from "next/cache";
import { getSql, hasDatabase, publicError } from "@/lib/db";
import { buildSearchIndex, searchIndex, type SearchIndex } from "@/lib/search/global-search";
import type { SearchResult } from "@/lib/search/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

/**
 * Global search over a cached index. The index is built once per day (its key) and again after each HubSpot sync,
 * which expires the "sales-reports" tag.
 */
export async function runGlobalSearch(query: string): Promise<SearchResult> {
  if (!hasDatabase() || !getSql()) return { ok: false, query, message: "The database is not connected." };
  try {
    return searchIndex(await cachedSearchIndex(todayIso()), query);
  } catch (error) {
    return { ok: false, query, message: publicError(error) };
  }
}

/** Builds (or reuses) the day's index. Errors are left for the search itself to report. */
export async function warmGlobalSearch() {
  if (!hasDatabase() || !getSql()) return;
  try {
    await cachedSearchIndex(todayIso());
  } catch {
    // The search shows the error.
  }
}

async function cachedSearchIndex(day: string): Promise<SearchIndex> {
  "use cache";
  cacheLife("hours");
  cacheTag("sales-reports");
  const index = await buildSearchIndex(new Date(`${day}T12:00:00`));
  if (index.state !== "ready") {
    throw new Error(index.state === "error" ? index.message : "The database is not connected.");
  }
  return index.data;
}
