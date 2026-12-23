import { dataGeneration, withGeneration } from "@/lib/data-generation";
import { cacheLife, cacheTag } from "next/cache";
import { SALES_REPORTS_TAG } from "@/lib/sales-cache";
import { getSql, hasDatabase, publicError } from "@/lib/db";
import type { Loaded } from "@/lib/directory/types";
import {
  buildShortLists,
  findCompanies,
  matchEntries,
  searchQuery,
  searchResult,
  type CompanyMatches,
  type SearchShortLists,
} from "@/lib/search/global-search";
import { SEARCH_MIN_LENGTH, type SearchResult } from "@/lib/search/model";
import { todayIso } from "@/lib/sources/sales-overview-model";

/**
 * Global search. Accounts and locations are queried by match; the short distributor and SKU lists are loaded whole. Both
 * are cached for the day (part of the key) and built again after each sync, which clears the shared sales results.
 */
export async function runGlobalSearch(raw: string): Promise<SearchResult> {
  if (!hasDatabase() || !getSql()) return { ok: false, query: raw, message: "The database is not connected." };
  const query = searchQuery(raw);
  if (query.length < SEARCH_MIN_LENGTH) return { ok: true, query, groups: [] };
  try {
    const day = todayIso();
    const [companies, lists] = await Promise.all([cachedCompanies(day, query), cachedShortLists(day)]);
    return searchResult(query, {
      ...companies,
      distributor: matchEntries(lists.distributor, query),
      sku: matchEntries(lists.sku, query),
    });
  } catch (error) {
    return { ok: false, query: raw, message: publicError(error) };
  }
}

/** Builds the day's distributor and SKU lists if they are not saved yet. */
export async function warmSearch(): Promise<{ state: "ready" } | { state: "error"; message: string }> {
  if (!hasDatabase() || !getSql()) return { state: "error", message: "The database is not connected." };
  try {
    await cachedShortLists(todayIso());
    return { state: "ready" };
  } catch (error) {
    return { state: "error", message: publicError(error) };
  }
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedShortLists(day: string): Promise<SearchShortLists> {
  return dataGeneration().then((generation) => cachedShortListsFor(generation, day));
}

async function cachedShortListsFor(generation: number, day: string): Promise<SearchShortLists> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  // Reads the distributor list and velocity, which are shared results too: they must use this version.
  return ready(await withGeneration(generation, () => buildShortLists(noon(day))));
}

/** The shared result for the data version pages read now. See data-generation.ts. */
function cachedCompanies(day: string, query: string): Promise<CompanyMatches> {
  return dataGeneration().then((generation) => cachedCompaniesFor(generation, day, query));
}

async function cachedCompaniesFor(generation: number, day: string, query: string): Promise<CompanyMatches> {
  "use cache: remote";
  cacheLife("hours");
  cacheTag(SALES_REPORTS_TAG);
  return ready(await findCompanies(query, noon(day)));
}

function noon(day: string) {
  return new Date(`${day}T12:00:00`);
}

function ready<T>(result: Loaded<T>): T {
  if (result.state === "ready") return result.data;
  throw new Error(result.state === "error" ? result.message : "The database is not connected.");
}
