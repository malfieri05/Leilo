import { POD_ACTIVE_DAYS, POD_TYPES, PRODUCT_PODS } from "@/config/sku-pods";

/**
 * When PODs start and stop.
 *
 * A POD is one location carrying one can flavor or one Kava powder flavor, or one location carrying Kava extract or
 * Kava flakes. It is active from a paid order until 180 days after the last one. It is gained on the first order, or
 * on an order that comes after a longer break, and lost on the 180th day with no reorder. Active at the end of a
 * period is always active at the start, plus gained, minus lost.
 */

export type PodKind = "can" | "powder" | "extract" | "flakes";
export const POD_KINDS: readonly PodKind[] = ["can", "powder", "extract", "flakes"];
export const POD_KIND_LABELS: Record<PodKind, string> = {
  can: "Can",
  powder: "Kava powder",
  extract: "Kava extract",
  flakes: "Kava flakes",
};

/**
 * CTEs `pod_days` (one row per POD per order day: loc_id, kind, item, day) and `pod_spells` (one row per unbroken
 * stretch of carrying it: loc_id, kind, item, gained, lost, where `lost` can be in the future) from the pod-line CTE
 * named `lines`, which needs loc_id and ship_date.
 */
export function podSpellCtes(lines: string) {
  return `pod_days AS (
      SELECT DISTINCT loc_id, ship_date AS day,
             CASE WHEN flavor IS NULL THEN CASE product_type WHEN '${PRODUCT_PODS.extract}' THEN 'extract' ELSE 'flakes' END
                  WHEN pod_type = '${POD_TYPES.drinkMix}' THEN 'powder' ELSE 'can' END AS kind,
             COALESCE(flavor, '') AS item
      FROM ${lines}
      WHERE flavor IS NOT NULL OR product_type IN ('${PRODUCT_PODS.extract}', '${PRODUCT_PODS.flakes}')
    ),
    pod_gaps AS (
      SELECT *, LAG(day) OVER w AS prev FROM pod_days WINDOW w AS (PARTITION BY loc_id, kind, item ORDER BY day)
    ),
    pod_runs AS (
      SELECT *, COUNT(*) FILTER (WHERE prev IS NULL OR day - prev > ${POD_ACTIVE_DAYS})
                  OVER (PARTITION BY loc_id, kind, item ORDER BY day) AS run
      FROM pod_gaps
    ),
    pod_spells AS (
      SELECT loc_id, kind, item, MIN(day) AS gained, MAX(day) + ${POD_ACTIVE_DAYS} AS lost
      FROM pod_runs GROUP BY loc_id, kind, item, run
    )`;
}
