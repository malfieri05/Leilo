import {
  GOAL_TYPES,
  GOAL_UNITS,
  TERRITORY_TAGS,
  type Goal,
  type GoalPlan,
  type GoalType,
  type GoalUnit,
  type TerritoryTag,
} from "@/lib/goals/model";

/**
 * Checks for edits sent from the Goals page. A Server Action can be called with anything, so every value is checked
 * here before it reaches the database.
 */

export type GoalPatch = Partial<Omit<Goal, "id" | "archived">>;

const COLUMNS: Record<keyof GoalPatch, string> = {
  name: "name",
  type: "type",
  unit: "unit",
  metric: "metric",
  baseline: "baseline",
  goalValue: "goal_value",
  goalGrowth: "goal_growth",
  quarterTargets: "quarter_targets",
  lowerIsBetter: "lower_is_better",
  territory: "territory",
  owner: "owner",
  notes: "notes",
  info: "info",
  statusText: "status_text",
  done: "done",
  doneOn: "done_on",
};
const WORDS: Record<keyof GoalPatch, string> = {
  name: "name",
  type: "type",
  unit: "unit",
  metric: "metric",
  baseline: "baseline",
  goalValue: "goal",
  goalGrowth: "goal",
  quarterTargets: "quarterly targets",
  lowerIsBetter: "direction",
  territory: "territory",
  owner: "owner",
  notes: "notes",
  info: "tooltip",
  statusText: "status",
  done: "done",
  doneOn: "done date",
};
const LENGTHS = { name: 160, owner: 80, notes: 600, info: 1500, statusText: 200, metric: 200 } as const;

const day = (value: unknown) => typeof value === "string" && /^20\d\d-\d\d-\d\d$/.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const amount = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && Math.abs(value) < 1e12;

export class EditError extends Error {}

/** The patch as columns to save, plus what changed in words. Throws EditError with a message for the person. */
export function goalPatch(patch: unknown, isMetric: (id: string) => boolean): { set: Record<string, unknown>; words: string[] } {
  if (!patch || typeof patch !== "object") throw new EditError("Nothing to save.");
  const set: Record<string, unknown> = {};
  const words = new Set<string>();
  for (const [key, value] of Object.entries(patch) as [keyof GoalPatch, unknown][]) {
    if (!Object.hasOwn(COLUMNS, key)) throw new EditError("That field cannot be edited.");
    set[COLUMNS[key]] = checked(key, value, isMetric);
    words.add(WORDS[key]);
  }
  if (!words.size) throw new EditError("Nothing to save.");
  return { set, words: [...words] };
}

function checked(key: keyof GoalPatch, value: unknown, isMetric: (id: string) => boolean): unknown {
  switch (key) {
    case "name": {
      const name = cleanText(value, LENGTHS.name);
      if (!name) throw new EditError("A goal needs a name.");
      return name;
    }
    case "owner":
    case "notes":
    case "info":
    case "statusText":
      return cleanText(value, LENGTHS[key]);
    case "type":
      if (!GOAL_TYPES.includes(value as GoalType)) throw new EditError("Pick one of the goal types.");
      return value;
    case "unit":
      if (!GOAL_UNITS.includes(value as GoalUnit)) throw new EditError("Pick $, count or %.");
      return value;
    case "territory":
      if (value != null && !TERRITORY_TAGS.includes(value as TerritoryTag)) throw new EditError("Pick one of the territories.");
      return value ?? null;
    case "metric": {
      const metric = cleanText(value, LENGTHS.metric);
      if (metric && !isMetric(metric)) throw new EditError("ARK has no metric like that.");
      return metric;
    }
    case "baseline":
    case "goalValue":
    case "goalGrowth":
      if (value != null && !amount(value)) throw new EditError("Enter a number.");
      return value ?? null;
    case "quarterTargets":
      if (value == null) return null;
      if (!Array.isArray(value) || value.length !== 4 || !value.every((item) => amount(item) && item >= 0)) throw new EditError("Enter all four quarterly targets.");
      return value;
    case "lowerIsBetter":
    case "done":
      if (typeof value !== "boolean") throw new EditError("That cannot be saved.");
      return value;
    case "doneOn":
      if (value != null && !day(value)) throw new EditError("Enter a date.");
      return value ?? null;
  }
}

export function cleanText(value: unknown, length: number): string | null {
  if (value == null) return null;
  if (typeof value !== "string") throw new EditError("That cannot be saved.");
  const text = value.trim();
  if (text.length > length) throw new EditError(`Keep it under ${length} characters.`);
  return text || null;
}

export function entryInput(value: unknown, on: unknown, note: unknown, today: string) {
  if (!amount(value)) throw new EditError("Enter a number.");
  if (!day(on)) throw new EditError("Enter a date.");
  if ((on as string) > today) throw new EditError("The date cannot be in the future.");
  return { value, on: on as string, note: cleanText(note, 300) };
}

/** Whether making `parentId` the parent of `goalId` would loop back to the goal. */
export function makesLoop(plan: Pick<GoalPlan, "parents">, goalId: string, parentId: string): boolean {
  const seen = new Set<string>();
  const queue = [parentId];
  while (queue.length) {
    const id = queue.pop()!;
    if (id === goalId) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    for (const link of plan.parents) if (link.goalId === id) queue.push(link.parentId);
  }
  return false;
}

/** The list with `id` moved to sit before `beforeId` (or last). */
export function movedBefore(ids: readonly string[], id: string, beforeId: string | null): string[] {
  const rest = ids.filter((item) => item !== id);
  const at = beforeId ? rest.indexOf(beforeId) : -1;
  return at < 0 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)];
}
