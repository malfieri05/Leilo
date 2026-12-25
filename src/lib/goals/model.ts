/** Types and small rules for the Goals page. No database access, so it can be used in the browser and tested alone. */

export const GOAL_VIEWS = ["overall", "nationwide", "southeast", "california"] as const;
export type GoalView = (typeof GOAL_VIEWS)[number];
export const GOAL_VIEW_LABELS: Record<GoalView, string> = {
  overall: "Overall",
  nationwide: "Nationwide",
  southeast: "Southeast",
  california: "California",
};

/** "nationwide" here is the goals doc's territory: every state outside the Southeast and California. */
export const TERRITORIES = ["nationwide", "southeast", "california"] as const;
export type Territory = (typeof TERRITORIES)[number];

export const TERRITORY_TAGS = ["national", ...TERRITORIES] as const;
export type TerritoryTag = (typeof TERRITORY_TAGS)[number];
export const TERRITORY_TAG_LABELS: Record<TerritoryTag, string> = {
  national: "National",
  nationwide: "Nationwide",
  southeast: "Southeast",
  california: "California",
};

export const GOAL_TYPES = ["auto", "manual", "checkbox", "status"] as const;
export type GoalType = (typeof GOAL_TYPES)[number];
export const GOAL_TYPE_LABELS: Record<GoalType, string> = {
  auto: "Auto number",
  manual: "Manual number",
  checkbox: "Checkbox",
  status: "Status text",
};

export const GOAL_UNITS = ["usd", "count", "pct"] as const;
export type GoalUnit = (typeof GOAL_UNITS)[number];
export const GOAL_UNIT_LABELS: Record<GoalUnit, string> = { usd: "$", count: "Count", pct: "%" };

/** What a section draws. "auto" lists its goals; the rest add a panel ARK works out. */
export const SECTION_LAYOUTS = [
  "auto",
  "kpi",
  "quarters",
  "retention-quarterly",
  "retention-pace",
  "retention-channel",
  "retention-direct",
] as const;
export type SectionLayout = (typeof SECTION_LAYOUTS)[number];

export type GoalSection = {
  id: string;
  view: GoalView;
  parentId: string | null;
  title: string;
  note: string | null;
  layout: SectionLayout;
  position: number;
  archived: boolean;
};

export type Goal = {
  id: string;
  name: string;
  type: GoalType;
  unit: GoalUnit;
  /** Which ARK number fills it (metrics.ts). Only for auto goals. */
  metric: string | null;
  /** Typed-in 2026 baseline. Null on an auto goal means ARK's own number. Percents are shares (0.15). */
  baseline: number | null;
  goalValue: number | null;
  /** The goal as growth on the baseline (0.2 is +20%). Used when `goalValue` is null. */
  goalGrowth: number | null;
  quarterTargets: number[] | null;
  lowerIsBetter: boolean;
  territory: TerritoryTag | null;
  owner: string | null;
  notes: string | null;
  info: string | null;
  statusText: string | null;
  done: boolean;
  doneOn: string | null;
  archived: boolean;
};

/** One goal in one section. The same goal can have several. */
export type Placement = { goalId: string; sectionId: string; position: number };

/** `goalId` counts toward `parentId`. `grouping` names the set it belongs to, such as "Channels" or "Territories". */
export type ParentLink = { goalId: string; parentId: string; grouping: string };

/** A dated value typed in for a manual goal. */
export type GoalEntry = { id: string; goalId: string; value: number; on: string; note: string | null; by: string; at: string };

export type GoalPlan = {
  sections: GoalSection[];
  goals: Goal[];
  placements: Placement[];
  parents: ParentLink[];
  entries: GoalEntry[];
};

export type GoalLogEntry = { id: string; at: string; actor: string; action: string; summary: string; undone: boolean };

export const isGoalView = (value: unknown): value is GoalView => GOAL_VIEWS.includes(value as GoalView);

/** The newest entry by date, then by when it was typed. */
export function latestEntry(entries: readonly GoalEntry[]): GoalEntry | null {
  let latest: GoalEntry | null = null;
  for (const entry of entries) {
    if (!latest || entry.on > latest.on || (entry.on === latest.on && entry.at > latest.at)) latest = entry;
  }
  return latest;
}

export function goalNumber(goal: Pick<Goal, "goalValue" | "goalGrowth">, baseline: number | null): number | null {
  if (goal.goalValue != null) return goal.goalValue;
  if (goal.goalGrowth != null && baseline != null) return baseline * (1 + goal.goalGrowth);
  return null;
}

/** "$1.95M", "1,950,000", "15%" or "+20%" as typed. Growth only when `allowGrowth` and it starts with + or -. */
export function parseGoalInput(
  raw: string,
  unit: GoalUnit,
  allowGrowth = false,
): { kind: "blank" } | { kind: "value"; value: number } | { kind: "growth"; value: number } | { kind: "error" } {
  const text = raw.trim().replace(/−/g, "-");
  if (!text) return { kind: "blank" };
  const match = /^([+-]?)\s*\$?\s*(\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)\s*([kKmM]?)\s*(%?)$/.exec(text);
  if (!match) return { kind: "error" };
  const [, sign, digits, scale, percent] = match;
  let value = Number(digits.replace(/,/g, ""));
  if (scale) value *= /k/i.test(scale) ? 1_000 : 1_000_000;
  if (sign === "-") value = -value;
  if (!Number.isFinite(value) || Math.abs(value) >= 1e12) return { kind: "error" };
  if (percent && sign && allowGrowth) return { kind: "growth", value: round(value / 100) };
  if (percent && unit !== "pct") return { kind: "error" };
  if (unit === "pct") {
    if (scale) return { kind: "error" };
    return { kind: "value", value: round(value / 100) };
  }
  return { kind: "value", value: unit === "count" ? Math.round(value) : Math.round(value * 100) / 100 };
}

const round = (value: number) => Math.round(value * 1e6) / 1e6;

export function formatGoalNumber(value: number | null, unit: GoalUnit): string {
  if (value == null) return "–";
  if (unit === "pct") return `${(value * 100).toFixed(1).replace(/\.0$/, "")}%`;
  if (unit === "count") return Math.round(value).toLocaleString("en-US");
  const size = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (size >= 999_500) return `${sign}$${(size / 1_000_000).toFixed(size >= 9_995_000 ? 1 : 2)}M`;
  if (size >= 9_995) return `${sign}$${Math.round(size / 1_000).toLocaleString("en-US")}K`;
  return `${sign}$${Math.round(size).toLocaleString("en-US")}`;
}

/** The exact number, for hover text and edit boxes. */
export function exactGoalNumber(value: number | null, unit: GoalUnit): string {
  if (value == null) return "";
  if (unit === "pct") return `${Math.round(value * 1e4) / 100}%`;
  const number = value.toLocaleString("en-US", { maximumFractionDigits: unit === "usd" ? 2 : 0 });
  return unit === "usd" ? `$${number}` : number;
}

export function formatGrowth(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "–";
  const percent = Math.round(value * 100);
  return `${percent > 0 ? "+" : percent < 0 ? "−" : ""}${Math.abs(percent).toLocaleString("en-US")}%`;
}
