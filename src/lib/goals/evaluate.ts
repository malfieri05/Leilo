import { PLAN_CHECK_TOLERANCE, SUM_TOLERANCE } from "@/config/goals";
import type { GoalFacts } from "@/lib/goals/facts";
import { dsdClaims, metricOption, readMetric, type MetricKind, type Reading } from "@/lib/goals/metrics";
import { formatGoalNumber, goalNumber, latestEntry, type Goal, type GoalPlan, type GoalUnit } from "@/lib/goals/model";
import { expectedFromQuarters, expectedLevel, expectedRevenue, paceRatio, paceStatus, type PaceStatus } from "@/lib/goals/pace";

export type SumCheck = {
  label: string;
  /** Children's goals added up. */
  sum: number;
  goal: number;
  /** sum − goal: below zero is short. */
  difference: number;
  status: "match" | "short" | "over";
  /** Children that have no goal yet. */
  blank: number;
  text: string;
};

/** Customer goal × revenue-per-customer goal against the total revenue goal. */
export type PlanCheck = {
  customers: number;
  perCustomer: number;
  /** customers × perCustomer. */
  product: number;
  revenue: number;
  /** (product − revenue) ÷ revenue. */
  gap: number;
  status: "match" | "short" | "over";
};

export type QuarterResult = {
  target: number | null;
  now: number | null;
  last: number;
  /** Against last year's quarter, at the same point while it runs. */
  growth: number | null;
  running: boolean;
  status: PaceStatus | null;
};

export type GoalResult = {
  baseline: number | null;
  /** ARK's own baseline, when an admin has typed another. */
  arkBaseline: number | null;
  /** False while the baseline year is still running. */
  baselineFinal: boolean;
  baselineNote: string | null;
  goal: number | null;
  now: number | null;
  /** The day `now` runs through, when it is not today. */
  through: string | null;
  /** Share of the goal reached. */
  progress: number | null;
  goalGrowth: number | null;
  /** Against the same point last year. */
  growth: number | null;
  lastSame: number | null;
  expected: number | null;
  status: PaceStatus | "not-started" | null;
  quarters: QuarterResult[] | null;
  checks: SumCheck[];
  /** On a revenue-per-customer goal, when the customer and total revenue goals have numbers. */
  plan: PlanCheck | null;
  info: string;
};

const growth = (value: number | null, base: number | null) => (value != null && base != null && base > 0 ? value / base - 1 : null);

export function sumCheck(label: string, children: readonly (number | null)[], goal: number, unit: GoalUnit): SumCheck {
  const sum = children.reduce((total: number, value) => total + (value ?? 0), 0);
  const blank = children.filter((value) => value == null).length;
  const difference = sum - goal;
  const status = Math.abs(difference) <= Math.abs(goal) * SUM_TOLERANCE ? "match" : difference < 0 ? "short" : "over";
  const money = (value: number) => formatGoalNumber(value, unit);
  const text =
    blank === children.length
      ? `${label}: no goals set yet, of ${money(goal)}`
      : status === "match"
        ? `${label} match ${money(goal)}${Math.abs(difference) >= 0.5 ? ` (${money(Math.abs(difference))} ${difference < 0 ? "under" : "over"} from rounding)` : ""}`
        : `${label} total ${money(sum)} of ${money(goal)}: ${money(Math.abs(difference))} ${status}`;
  return { label, sum, goal, difference, status, blank, text: blank > 0 && blank < children.length ? `${text}, ${blank} blank` : text };
}

const PACE_INFO: Record<MetricKind, string> = {
  flow: "Pace: expected to date is each 2026 month grown a little more than the one before. January gets half the yearly growth rate and it rises evenly, so the twelve months add up to the goal. Lines that sold in under 9 months of 2026 use an even month instead.",
  level: "Pace: the gain needed is spread over the year with less in the early months and more in the late ones.",
  rate: "Pace: compared with the goal itself, since it has to hold all year.",
  retention: "Pace: the same point last year, scaled up to the goal. KEHE and DSD count only through the date each distributor has reported to. More stores come back as the year goes on.",
};
const QUARTER_PACE_INFO = "Pace: finished quarters' targets in full, plus the running quarter's by days passed.";
const CHIP_INFO = "Ahead is 105% of expected or more, On pace 95% to 105%, Behind under 95%.";

/** Every goal's numbers, from the plan (live) and ARK's facts (cached). */
export function evaluateGoals(plan: GoalPlan, facts: GoalFacts): Record<string, GoalResult> {
  const live = plan.goals.filter((goal) => !goal.archived);
  const claims = dsdClaims(live.filter((goal) => goal.type === "auto").map((goal) => goal.metric));
  const readings = new Map<string, Reading | null>();
  const read = (metric: string) => {
    if (!readings.has(metric)) readings.set(metric, readMetric(metric, facts, claims));
    return readings.get(metric)!;
  };
  const results: Record<string, GoalResult> = {};
  for (const goal of plan.goals) {
    results[goal.id] = goal.type === "auto" ? autoResult(goal, facts, goal.metric ? read(goal.metric) : null) : manualResult(goal, plan, facts);
  }
  for (const goal of live) {
    const result = results[goal.id];
    if (result.goal == null) continue;
    const groups = new Map<string, (number | null)[]>();
    for (const link of plan.parents) {
      if (link.parentId !== goal.id || !live.some((child) => child.id === link.goalId && child.unit === goal.unit)) continue;
      groups.set(link.grouping, [...(groups.get(link.grouping) ?? []), results[link.goalId].goal]);
    }
    result.checks = [...groups].map(([label, children]) => sumCheck(label, children, result.goal!, goal.unit));
    if (goal.quarterTargets) result.checks.push(sumCheck("Quarterly targets", goal.quarterTargets, result.goal, goal.unit));
  }
  // Worked out on every load from the goals as saved, so editing any of the three changes it at once.
  const goalOf = (metric: string) => {
    const found = live.find((goal) => goal.type === "auto" && goal.metric === metric);
    return found ? results[found.id].goal : null;
  };
  for (const goal of live) {
    if (goal.type !== "auto" || goal.metric !== "rev-per-customer:all") continue;
    results[goal.id].plan = planCheck(goalOf("customers:all"), results[goal.id].goal, goalOf("rev:all:all"));
  }
  return results;
}

export function planCheck(customers: number | null, perCustomer: number | null, revenue: number | null): PlanCheck | null {
  if (customers == null || perCustomer == null || !revenue) return null;
  const product = customers * perCustomer;
  const gap = (product - revenue) / revenue;
  return { customers, perCustomer, product, revenue, gap, status: Math.abs(gap) <= PLAN_CHECK_TOLERANCE ? "match" : gap < 0 ? "short" : "over" };
}

function finish(goal: Goal, kind: MetricKind | null, reading: Reading, base: { baseline: number | null; ark: number | null; info: string }, facts: GoalFacts): GoalResult {
  const target = goalNumber(goal, base.baseline);
  const { now, through } = reading;
  let expected: number | null = null;
  const quarterly = kind === "flow" && goal.quarterTargets != null;
  if (facts.started && target != null && now != null && kind) {
    if (quarterly) expected = expectedFromQuarters(goal.quarterTargets!, facts.year, through);
    else if (kind === "flow") expected = expectedRevenue(scaled(reading, base.baseline), target, facts.year, through);
    else if (kind === "level") expected = expectedLevel(base.baseline ?? 0, target, facts.year, through);
    else if (kind === "rate") expected = target;
    else expected = reading.lastSame != null && reading.baseline ? target * (reading.lastSame / reading.baseline) : null;
  }
  const ratio = expected != null && now != null ? paceRatio(now, expected, goal.lowerIsBetter) : null;
  const quarters =
    kind === "flow" && reading.quarters
      ? reading.quarters.map((quarter, index): QuarterResult => {
          const targetValue = goal.quarterTargets?.[index] ?? null;
          const end = `${facts.year}-${String(index * 3 + 3).padStart(2, "0")}-${index === 0 || index === 3 ? 31 : 30}`;
          const only = goal.quarterTargets?.map((value, at) => (at === index ? value : 0));
          const due = only && quarter.now != null ? expectedFromQuarters(only, facts.year, through) : null;
          const quarterRatio = due != null ? paceRatio(quarter.now!, due) : null;
          return {
            target: targetValue,
            now: quarter.now,
            last: quarter.last,
            growth: growth(quarter.now, quarter.lastSame),
            running: quarter.now != null && through < end,
            status: quarterRatio == null ? null : paceStatus(quarterRatio),
          };
        })
      : null;
  return {
    baseline: base.baseline,
    arkBaseline: base.ark,
    baselineFinal: facts.started,
    baselineNote: reading.note ?? null,
    goal: target,
    now,
    through: now != null && through < facts.today ? through : null,
    progress: target && now != null ? Math.max(0, goal.lowerIsBetter ? (now > 0 ? Math.min(1, target / now) : 1) : now / target) : null,
    goalGrowth: growth(target, base.baseline),
    growth: facts.started ? growth(now, reading.lastSame) : null,
    lastSame: reading.lastSame,
    expected,
    status: target == null || !kind ? null : !facts.started ? "not-started" : ratio == null ? null : paceStatus(ratio),
    quarters,
    checks: [],
    plan: null,
    info: [base.info, kind ? `${quarterly ? QUARTER_PACE_INFO : PACE_INFO[kind].replaceAll("2026", String(facts.year - 1))} ${CHIP_INFO}` : ""].filter(Boolean).join("\n\n"),
  };
}

/** Last year's months, sized to a baseline an admin typed over ARK's. */
function scaled(reading: Reading, baseline: number | null) {
  const months = reading.months ?? Array.from({ length: 12 }, () => (baseline ?? 0) / 12);
  if (baseline == null || !reading.baseline || baseline === reading.baseline) return months;
  return months.map((value) => value * (baseline / reading.baseline!));
}

function autoResult(goal: Goal, facts: GoalFacts, reading: Reading | null): GoalResult {
  const option = goal.metric ? metricOption(goal.metric, facts) : null;
  const empty: Reading = { baseline: null, now: null, lastSame: null, through: facts.today };
  return finish(
    goal,
    reading && option ? option.kind : null,
    reading ?? empty,
    {
      baseline: goal.baseline ?? reading?.baseline ?? null,
      ark: goal.baseline != null ? (reading?.baseline ?? null) : null,
      info: goal.info ?? option?.info ?? "No ARK metric is picked for this goal yet, so it has no current number.",
    },
    facts,
  );
}

/** Typed-in numbers: the newest entry dated in the goal year, against the last one from the year before. */
function manualResult(goal: Goal, plan: GoalPlan, facts: GoalFacts): GoalResult {
  const entries = plan.entries.filter((entry) => entry.goalId === goal.id);
  const inYear = (year: number) => entries.filter((entry) => entry.on.startsWith(`${year}-`) && entry.on <= facts.today);
  const now = latestEntry(inYear(facts.year));
  const last = latestEntry(inYear(facts.year - 1));
  const baseline = goal.baseline ?? last?.value ?? null;
  const same = latestEntry(inYear(facts.year - 1).filter((entry) => now != null && entry.on <= `${facts.year - 1}${now.on.slice(4)}`));
  const kind: MetricKind = goal.unit === "pct" ? "rate" : goal.unit === "usd" ? "flow" : "level";
  const reading: Reading = { baseline, now: now?.value ?? null, lastSame: same?.value ?? null, through: now?.on ?? facts.today };
  const numeric = goal.type === "manual";
  const info = goal.info ?? (numeric ? "Typed in by an admin. Every entry is kept with its date and who added it, and the newest one shows here." : "");
  const result = finish(goal, numeric ? kind : null, reading, { baseline, ark: null, info }, facts);
  return numeric ? { ...result, baselineFinal: true } : { ...result, status: null };
}
