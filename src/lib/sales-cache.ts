import { revalidateTag } from "next/cache";

/**
 * Tag on every shared ("use cache: remote") sales result: the sales pages, the overview lists, the DSD map and search.
 * On Vercel all servers read the same copy, so anything that changes sales data must clear it.
 */
export const SALES_REPORTS_TAG = "sales-reports";

/**
 * Marks every shared result stale: each is served once more while it reloads, so no visitor waits. Only the fallback
 * for when a sync cannot start a new data version (see data-generation.ts and refreshAfterSync).
 */
export function clearSalesReports() {
  revalidateTag(SALES_REPORTS_TAG, "max");
}
