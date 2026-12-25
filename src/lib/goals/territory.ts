import type { Territory } from "@/lib/goals/model";
import { SOUTHEAST_STATES } from "@/lib/sources/sales-overview-model";

/** The goals doc's three territories. Every other state, and a blank one, is "nationwide", so the three add up to all. */
export function territorySql(state: string) {
  const southeast = SOUTHEAST_STATES.map((code) => `'${code}'`).join(", ");
  return `CASE WHEN ${state} IN (${southeast}) THEN 'southeast' WHEN ${state} = 'CA' THEN 'california' ELSE 'nationwide' END`;
}

export function territoryOf(state: string | null): Territory {
  if (state === "CA") return "california";
  return (SOUTHEAST_STATES as readonly string[]).includes(state ?? "") ? "southeast" : "nationwide";
}
