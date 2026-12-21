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

/** Which of the four a pod line belongs to, and whether it is a POD at all. */
export const POD_KIND_SQL = `CASE WHEN flavor IS NULL THEN CASE product_type WHEN '${PRODUCT_PODS.extract}' THEN 'extract' ELSE 'flakes' END
                  WHEN pod_type = '${POD_TYPES.drinkMix}' THEN 'powder' ELSE 'can' END`;
export const CREDITS_POD_SQL = `(flavor IS NOT NULL OR product_type IN ('${PRODUCT_PODS.extract}', '${PRODUCT_PODS.flakes}'))`;

/**
 * CTEs `pod_days` (one row per POD per order day: loc_id, kind, item, day) and `pod_spells` (one row per unbroken
 * stretch of carrying it: loc_id, kind, item, gained, lost, where `lost` can be in the future) from the pod-line CTE
 * named `lines`, which needs loc_id and ship_date. `group` is one more column of `lines` to keep apart, such as a channel.
 */
export function podSpellCtes(lines: string, group?: string) {
  const g = group ? `${group}, ` : "";
  return `pod_days AS (
      SELECT DISTINCT ${g}loc_id, ship_date AS day,
             ${POD_KIND_SQL} AS kind,
             COALESCE(flavor, '') AS item
      FROM ${lines}
      WHERE ${CREDITS_POD_SQL}
    ),
    pod_gaps AS (
      SELECT *, LAG(day) OVER w AS prev FROM pod_days WINDOW w AS (PARTITION BY ${g}loc_id, kind, item ORDER BY day)
    ),
    pod_runs AS (
      SELECT *, COUNT(*) FILTER (WHERE prev IS NULL OR day - prev > ${POD_ACTIVE_DAYS})
                  OVER (PARTITION BY ${g}loc_id, kind, item ORDER BY day) AS run
      FROM pod_gaps
    ),
    pod_spells AS (
      SELECT ${g}loc_id, kind, item, MIN(day) AS gained, MAX(day) + ${POD_ACTIVE_DAYS} AS lost
      FROM pod_runs GROUP BY ${g}loc_id, kind, item, run
    )`;
}
