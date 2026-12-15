import type { SyncResult } from "@/lib/sources/types";

export function shouldRefreshSalesReports(result: Pick<SyncResult, "ok" | "wrote">) {
  return result.ok || result.wrote === true;
}
