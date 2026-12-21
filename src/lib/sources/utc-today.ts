import { cacheLife } from "next/cache";

/**
 * Today's UTC date, for pages that pass it into a cached result. Pages may not read the clock directly before they
 * reach request data, so it comes from a short-lived cache, like the sales pages' own clock.
 */
export async function utcToday(): Promise<string> {
  "use cache";
  cacheLife("minutes");
  return new Date().toISOString().slice(0, 10);
}
