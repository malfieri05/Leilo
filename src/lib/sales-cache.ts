import { revalidateTag } from "next/cache";

/**
 * Tag on every shared ("use cache: remote") sales result: the sales pages, the overview lists, the DSD map and search.
 * On Vercel all servers read the same copy, so anything that changes sales data must clear it.
 */
export const SALES_REPORTS_TAG = "sales-reports";

/** Clears the shared results from a cron route. Call it even when a sync fails: a failed sync can have saved some rows. */
export function clearSalesReports() {
  revalidateTag(SALES_REPORTS_TAG, { expire: 0 });
}
