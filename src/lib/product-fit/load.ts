import { cacheLife, cacheTag, revalidateTag } from "next/cache";
import { ensureSchema, getSql, leiloOrganizationId, type Sql } from "@/lib/db";
import { STARTING_FIT_CONFIG, type FitConfig } from "@/lib/product-fit/model";
import { applyFitRules, readFitState } from "@/lib/product-fit/store";

export const PRODUCT_FIT_TAG = "product-fit";

/**
 * The Product Fit rules POD Gaps uses, shared. Like the data version (data-generation.ts), it is re-read in the
 * background every 30 seconds as well as cleared by "Recalculate now", since a cleared tag takes effect only when the
 * job that cleared it ends.
 */
export async function appliedFitState(): Promise<FitConfig> {
  "use cache: remote";
  cacheLife({ stale: 30, revalidate: 30, expire: 60 * 60 * 24 * 30 });
  cacheTag(PRODUCT_FIT_TAG);
  return readAppliedFit();
}

/** Straight from the database, for the refresh after a sync and for "Recalculate now". */
export async function readAppliedFit(): Promise<FitConfig> {
  const sql = getSql();
  if (!sql) return STARTING_FIT_CONFIG;
  await ensureSchema();
  return (await readFitState(sql, await leiloOrganizationId(sql))).applied;
}

export function forgetAppliedFit() {
  revalidateTag(PRODUCT_FIT_TAG, { expire: 0 });
}

/** After a sync: rule changes made since the last "Recalculate now" take effect. A failure is logged, not thrown. */
export async function applyFitAfterSync(sql: Sql) {
  try {
    await ensureSchema();
    const applied = await applyFitRules(sql, await leiloOrganizationId(sql), "sync");
    if (applied) forgetAppliedFit();
  } catch (error) {
    console.error("Could not apply the Product Fit rules after the sync.", error);
  }
}
