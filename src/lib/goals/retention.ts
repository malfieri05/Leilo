import { addDays } from "@/lib/sources/sales-overview-model";

/**
 * Retention for the 2027 goals. The rules are the ones in docs/audits/retention-baseline.md. Counts are LOCATIONS.
 *
 * A store bought in a period when it has a paid order above $0. Returns lower revenue but are not orders. In a
 * self-distribution chain one store orders for the rest, so every store of the chain counts as buying, and revenue is
 * followed for the chain as a whole.
 */
export const RETENTION_CHANNELS = ["all", "Direct", "KEHE", "DSD"] as const;
export type RetentionChannel = (typeof RETENTION_CHANNELS)[number];

export type PaidRow = {
  loc: string;
  /** Top company of the chain. */
  root: string;
  day: string;
  revenue: number;
  channel: string;
  /** DSD partner, for its own last report date. */
  partner?: string;
  /** The chain is marked Self-Distribution. */
  self: boolean;
};
/** Stores of the marked chains, by top company. */
export type SelfChains = Record<string, string[]>;

/** A distributor quiet for longer than this has stopped, so orders it no longer brings count as lost. */
const REPORT_LAG_DAYS = 60;

type Span = { from: string; to: string };
export type Kept = { base: number; kept: number; rate: number | null };
export type RetentionPair = { customers: Kept; revenue: Kept };
export type RetentionQuarter = RetentionPair & {
  year: number;
  quarter: number;
  /** Not finished as of today. */
  partial: boolean;
};

export type RetentionReport = {
  year: number;
  /** The year before last → last year: the baseline. */
  last: Record<RetentionChannel, RetentionPair>;
  /** Last year → this year so far. Null until the year starts. */
  current: Record<RetentionChannel, RetentionPair> | null;
  /** The baseline pair on this date a year ago, counting only what each distributor has reported to this year. */
  samePoint: Record<RetentionChannel, RetentionPair> | null;
  /** Four quarters of last year, then the started quarters of this year. */
  quarters: RetentionQuarter[];
  /** By quarter of this year: last year's, counting only what each distributor has reported to this year. */
  quarterSamePoint: Record<number, RetentionPair>;
  /** Plain average of last year's four quarters. */
  quarterAverage: { customers: number | null; revenue: number | null };
  /** Share of the prior year's stores back by the end of each month. */
  pace: { last: (number | null)[]; current: (number | null)[] };
  /** Direct only: stores that bought Direct one year and Direct again the next. */
  direct: { from: number; to: number; partial: boolean; pair: RetentionPair }[];
};

const rate = (kept: number, base: number) => (base > 0 ? kept / base : null);
const min = (left: string, right: string) => (left < right ? left : right);
const yearSpan = (year: number, today: string): Span => ({ from: `${year}-01-01`, to: min(`${year}-12-31`, today) });

export function quarterSpan(year: number, quarter: number, today = "9999-12-31"): Span {
  const from = `${year}-${String(quarter * 3 - 2).padStart(2, "0")}-01`;
  const next = quarter === 4 ? `${year + 1}-01-01` : `${year}-${String(quarter * 3 + 1).padStart(2, "0")}-01`;
  return { from, to: min(addDays(next, -1), today) };
}

/** The same calendar day in another year; Feb 29 becomes Feb 28. */
export function sameDayIn(year: number, day: string) {
  const rest = day.slice(4);
  return `${year}${rest === "-02-29" && new Date(Date.UTC(year, 1, 29)).getUTCMonth() !== 1 ? "-02-28" : rest}`;
}

/**
 * KEHE and DSD sales reach ARK weeks after they happen, and last year's are all in. So a comparison with "this date
 * last year" takes each distributor's orders of last year only through the date it has reported to this year.
 */
export function reportedBy(rows: readonly PaidRow[], year: number, today: string): (row: PaidRow) => boolean {
  const reporter = (row: PaidRow) => `${row.channel}/${row.partner ?? ""}`;
  const latest = new Map<string, string>();
  for (const row of rows) {
    if (row.channel === "Direct" || row.day > today) continue;
    if (row.day > (latest.get(reporter(row)) ?? "")) latest.set(reporter(row), row.day);
  }
  const oldest = addDays(today, -REPORT_LAG_DAYS);
  const lastYear = sameDayIn(year - 1, today);
  return (row) => {
    if (row.channel === "Direct") return true;
    const through = latest.get(reporter(row)) ?? "";
    if (through < oldest) return row.day <= lastYear;
    // Still in last year: nothing of this year is in yet, so none of last year's counts either.
    return through >= `${year}-01-01` && row.day <= sameDayIn(year - 1, through);
  };
}

export function retentionCalculator(rows: readonly PaidRow[], chains: SelfChains) {
  const inSpan = (row: PaidRow, span: Span, channel: RetentionChannel) =>
    row.day >= span.from && row.day <= span.to && (channel === "all" || row.channel === channel);

  function buyers(span: Span, channel: RetentionChannel, counts?: (row: PaidRow) => boolean) {
    const stores = new Set<string>();
    const ordering = new Set<string>();
    for (const row of rows) {
      if (row.revenue <= 0 || !inSpan(row, span, channel) || (counts && !counts(row))) continue;
      if (row.self) ordering.add(row.root);
      else stores.add(row.loc);
    }
    for (const root of ordering) for (const store of chains[root] ?? []) stores.add(store);
    return stores;
  }

  const unit = (row: PaidRow) => (row.self ? `chain:${row.root}` : row.loc);

  /** Who bought in `before` and bought again in `after`, and what they spent. `counts` limits the `after` orders. */
  function pair(before: Span, after: Span, channel: RetentionChannel = "all", counts?: (row: PaidRow) => boolean): RetentionPair {
    const base = buyers(before, channel);
    const again = buyers(after, channel, counts);
    let kept = 0;
    for (const store of base) if (again.has(store)) kept += 1;
    const units = new Set<string>();
    for (const row of rows) if (row.revenue > 0 && inSpan(row, before, channel)) units.add(unit(row));
    let spent = 0;
    let then = 0;
    for (const row of rows) {
      if (!units.has(unit(row))) continue;
      if (inSpan(row, before, channel)) spent += row.revenue;
      if (inSpan(row, after, channel) && (!counts || counts(row))) then += row.revenue;
    }
    return { customers: { base: base.size, kept, rate: rate(kept, base.size) }, revenue: { base: spent, kept: then, rate: rate(then, spent) } };
  }

  /** The 12 months before the quarter against the quarter. Revenue is compared with their average quarter. */
  function quarter(year: number, number: number, today: string, counts?: (row: PaidRow) => boolean): RetentionPair {
    const span = quarterSpan(year, number, today);
    const result = pair({ from: `${year - 1}${span.from.slice(4)}`, to: addDays(span.from, -1) }, span, "all", counts);
    const average = result.revenue.base / 4;
    return { customers: result.customers, revenue: { base: average, kept: result.revenue.kept, rate: rate(result.revenue.kept, average) } };
  }

  return { pair, quarter };
}

export function buildRetention(rows: readonly PaidRow[], chains: SelfChains, year: number, today: string): RetentionReport {
  const { pair, quarter } = retentionCalculator(rows, chains);
  const started = today >= `${year}-01-01`;
  const reported = reportedBy(rows, year, min(today, `${year}-12-31`));
  const everyChannel = (before: Span, after: Span, counts?: (row: PaidRow) => boolean) =>
    Object.fromEntries(RETENTION_CHANNELS.map((channel) => [channel, pair(before, after, channel, counts)])) as Record<RetentionChannel, RetentionPair>;
  const lastBefore = yearSpan(year - 2, today);
  const thisBefore = yearSpan(year - 1, today);
  const day = min(today, `${year}-12-31`);
  const lastDay = sameDayIn(year - 1, day);

  const quarters: RetentionQuarter[] = [];
  for (const at of [year - 1, year]) {
    for (let number = 1; number <= 4; number += 1) {
      const span = quarterSpan(at, number);
      if (span.from > today) continue;
      quarters.push({ year: at, quarter: number, partial: span.to > today, ...quarter(at, number, today) });
    }
  }
  const last = quarters.filter((item) => item.year === year - 1);
  const average = (values: (number | null)[]) =>
    values.length === 4 && values.every((value) => value != null) ? values.reduce((sum: number, value) => sum + value!, 0) / 4 : null;

  const curve = (at: number) =>
    Array.from({ length: 12 }, (_, index) => {
      const month = `${at}-${String(index + 1).padStart(2, "0")}`;
      if (`${month}-01` > today) return null;
      const end = addDays(index === 11 ? `${at + 1}-01-01` : `${at}-${String(index + 2).padStart(2, "0")}-01`, -1);
      return pair(yearSpan(at - 1, today), { from: `${at}-01-01`, to: min(end, today) }).customers.rate;
    });

  const direct: RetentionReport["direct"] = [];
  for (let to = 2023; to <= year; to += 1) {
    if (`${to}-01-01` > today) break;
    direct.push({ from: to - 1, to, partial: `${to}-12-31` > today, pair: pair(yearSpan(to - 1, today), yearSpan(to, today), "Direct") });
  }

  return {
    year,
    last: everyChannel(lastBefore, thisBefore),
    current: started ? everyChannel(thisBefore, yearSpan(year, today)) : null,
    samePoint: started ? everyChannel(lastBefore, { from: `${year - 1}-01-01`, to: lastDay }, reported) : null,
    quarters,
    quarterSamePoint: Object.fromEntries(
      quarters.filter((item) => item.year === year).map((item) => [item.quarter, quarter(year - 1, item.quarter, lastDay, reported)]),
    ),
    quarterAverage: { customers: average(last.map((item) => item.customers.rate)), revenue: average(last.map((item) => item.revenue.rate)) },
    pace: { last: curve(year - 1), current: curve(year) },
    direct,
  };
}
