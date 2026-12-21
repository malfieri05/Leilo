import type { PodKind } from "@/lib/pods/events";

/**
 * The four growth charts on the sales pages. All of them use the page's retail orders: Direct customers and stores
 * buying through DSD, KEHE or UNFI, never a distributor's own purchases.
 */
export type ChartData = {
  /** First and last day charted. `from` is the first order when the period is All time. */
  from: string;
  to: string;
  flow: FlowMonth[];
  pods: { months: ChartMonth[]; windowDays: number | null; points: { month: string; counts: Record<PodKind, number> }[] };
  states: StateRow[];
  cohorts: CohortData;
};

export type ChartMonth = { key: string; label: string; from: string; to: string };

export type FlowMonth = ChartMonth & { start: number; added: number; back: number; lost: number; end: number };

/** Which bar of the waterfall was clicked. */
export const FLOW_STEPS = ["start", "added", "back", "lost", "end"] as const;
export type FlowStep = (typeof FLOW_STEPS)[number];
export const FLOW_LABELS: Record<FlowStep, string> = {
  start: "Active at the start",
  added: "New",
  back: "Reactivated",
  lost: "Lost",
  end: "Active at the end",
};

/** `state` is a two-letter code, or "" when neither the order nor the company has one. */
export type StateRow = { state: string; revenue: number; locations: number; canPods: number };

export type CohortData = {
  /** Points on the time axis, oldest first. */
  buckets: { key: string; label: string }[];
  /** One row per quarter of first order, oldest first. `revenue` lines up with `buckets`. */
  rows: { quarter: string; accounts: number; active: number; revenue: number[] }[];
};

/** One unbroken stretch of a location being active. `lost` is the first day it no longer is. */
export type Spell = { first: boolean; gained: string; lost: string };

/** Active on day D: gained on or before D, and not lost yet. The same rule as PODs and the 180-day Past rule. */
export function locationFlow(spells: readonly Spell[], months: readonly ChartMonth[]): FlowMonth[] {
  return months.map((month) => {
    const out = { ...month, start: 0, added: 0, back: 0, lost: 0, end: 0 };
    for (const spell of spells) {
      if (spell.gained < month.from && spell.lost >= month.from) out.start += 1;
      if (spell.gained >= month.from && spell.gained <= month.to) out[spell.first ? "added" : "back"] += 1;
      if (spell.lost >= month.from && spell.lost <= month.to) out.lost += 1;
      if (spell.gained <= month.to && spell.lost > month.to) out.end += 1;
    }
    return out;
  });
}

/** Calendar months from the one `from` is in to the one `to` is in, cut at both ends. */
export function monthsBetween(from: string, to: string): ChartMonth[] {
  const out: ChartMonth[] = [];
  let [year, month] = from.split("-").map(Number);
  for (;;) {
    const start = iso(year, month, 1);
    if (start > to) return out;
    const end = iso(year, month + 1, 0);
    out.push({
      key: start.slice(0, 7),
      label: monthLabel(start),
      from: start < from ? from : start,
      to: end > to ? to : end,
    });
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

export function monthLabel(day: string) {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
}

function iso(year: number, month: number, day: number) {
  return new Date(Date.UTC(year, month - 1, day)).toISOString().slice(0, 10);
}

export type CohortGrain = "week" | "month" | "quarter";

/** Weeks for a short period, months for up to two and a half years, quarters for longer. */
export function cohortGrain(from: string, to: string): CohortGrain {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000 + 1;
  return days <= 62 ? "week" : days <= 915 ? "month" : "quarter";
}

/** Every bucket from `from` to `to`, so a quiet week or month still has a point. */
export function cohortBuckets(from: string, to: string, grain: CohortGrain) {
  const out: { key: string; label: string }[] = [];
  const day = new Date(`${from}T00:00:00Z`);
  if (grain === "week") day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  else day.setUTCDate(1);
  if (grain === "quarter") day.setUTCMonth(Math.floor(day.getUTCMonth() / 3) * 3);
  while (day.toISOString().slice(0, 10) <= to) {
    const key = day.toISOString().slice(0, 10);
    const label =
      grain === "quarter"
        ? quarterLabel(`${key.slice(0, 4)}-Q${Math.floor(day.getUTCMonth() / 3) + 1}`)
        : grain === "month"
          ? monthLabel(key)
          : `Week of ${day.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })}`;
    out.push({ key, label });
    if (grain === "week") day.setUTCDate(day.getUTCDate() + 7);
    else day.setUTCMonth(day.getUTCMonth() + (grain === "month" ? 1 : 3));
  }
  return out;
}

/** "2025-Q3" to "Q3 2025". */
export function quarterLabel(quarter: string) {
  const [year, q] = quarter.split("-");
  return `${q} ${year}`;
}

/** Newest cohorts on their own, older ones together, so the areas stay readable. The table lists every quarter. */
export function foldCohorts(rows: CohortData["rows"], keep = 7) {
  if (rows.length <= keep + 1) return rows.map((row) => ({ ...row, label: quarterLabel(row.quarter) }));
  const old = rows.slice(0, rows.length - keep);
  const recent = rows.slice(rows.length - keep);
  return [
    {
      quarter: "older",
      label: `Before ${quarterLabel(recent[0].quarter)}`,
      accounts: old.reduce((sum, row) => sum + row.accounts, 0),
      active: old.reduce((sum, row) => sum + row.active, 0),
      revenue: old[0].revenue.map((_, index) => old.reduce((sum, row) => sum + row.revenue[index], 0)),
    },
    ...recent.map((row) => ({ ...row, label: quarterLabel(row.quarter) })),
  ];
}

/**
 * Lower ends of up to `steps` shades, so each shade covers about as many states as the next, rounded to readable
 * numbers. Sales are too uneven for equal steps: California alone would leave the rest of the map one color.
 */
export function shadeBreaks(values: readonly number[], steps = 6): number[] {
  const sorted = values.filter((value) => value > 0).sort((a, b) => a - b);
  if (!sorted.length) return [];
  const breaks = [0];
  for (let step = 1; step < steps; step += 1) {
    const value = sorted[Math.floor((step * sorted.length) / steps)];
    const unit = 10 ** Math.max(0, Math.floor(Math.log10(value)));
    const rounded = Math.max(1, Math.round(value / unit)) * unit;
    if (rounded > breaks[breaks.length - 1] && rounded <= sorted[sorted.length - 1]) breaks.push(rounded);
  }
  return breaks;
}

/** Index of the shade for a value, or -1 for nothing sold. */
export function shadeOf(value: number, breaks: readonly number[]) {
  return value > 0 ? breaks.findLastIndex((from) => value >= from) : -1;
}
