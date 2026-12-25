import { GOAL_YEAR } from "@/config/goals";
import { getSql, leiloOrganizationId } from "@/lib/db";
import { saveCustomerSnapshot } from "@/lib/goals/adapters/active-customer-count";
import { countsToSave, loadGoalFacts } from "@/lib/goals/facts";
import { todayIso } from "@/lib/sources/sales-overview-model";

/** The day to save the year-end customer count under, when `now` is Dec 31 of the year before the goal year in Chicago. */
export function yearEndSaveDay(now: Date, goalYear = GOAL_YEAR): string | null {
  const day = todayIso(now, "America/Chicago");
  return day === `${goalYear - 1}-12-31` ? day : null;
}

/**
 * The Goals page's numbers, loaded by the warm-up after each sync and deploy and at each new day, so no visitor waits
 * for them. On Dec 31 (Chicago time) it also saves the customer count the goal year is measured from, after each sync
 * that day, so the row ends up with the day's last count and stays fixed from Jan 1 on.
 */
export async function warmGoals(now: Date): Promise<{ state: "ready" } | { state: "error"; message: string }> {
  const facts = await loadGoalFacts(GOAL_YEAR, todayIso(now));
  const day = yearEndSaveDay(now);
  if (!day) return { state: "ready" };
  const counts = countsToSave(facts);
  const sql = getSql();
  if (!counts || !sql) return { state: "error", message: "The Dec 31 customer count could not be read, so it was not saved." };
  await saveCustomerSnapshot(sql, await leiloOrganizationId(sql), day, counts);
  return { state: "ready" };
}
