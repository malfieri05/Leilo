import { DAY_180_COHORT, DIRECT_REST, DIRECT_SOURCES, GOAL_RETAILERS, POD_WINDOW_DAYS } from "@/config/goals";
import type { DayValue, FillFact, GoalFacts, LevelFacts, RevenueFact } from "@/lib/goals/facts";
import { TERRITORIES, type GoalUnit, type Territory } from "@/lib/goals/model";
import { RETENTION_CHANNELS, sameDayIn, type RetentionChannel } from "@/lib/goals/retention";

/**
 * The ARK numbers a goal can use. A metric is a short ID saved on the goal, such as `rev:direct:southeast` or
 * `dsd:52706785428`. This file says what each one is called, explains it, and reads it from the facts.
 */

export type MetricKind =
  /** Adds up over the year: revenue. */
  | "flow"
  /** A count or average on a day. */
  | "level"
  /** A rate that has to hold all year: fill rate. */
  | "rate"
  /** Climbs through the year as stores come back. */
  | "retention";

export type MetricOption = { id: string; label: string; group: string; unit: GoalUnit; kind: MetricKind; info: string };

const CHANNEL_NAMES = { all: "All channels", direct: "Direct", kehe: "KEHE", dsd: "DSD", unfi: "UNFI" } as const;
type ChannelId = keyof typeof CHANNEL_NAMES;
const ORDER_CHANNEL: Record<Exclude<ChannelId, "all">, string> = { direct: "Direct", kehe: "KEHE", dsd: "DSD", unfi: "UNFI" };
const PLACE: Record<Territory | "all", string> = {
  all: "All territories",
  nationwide: "Nationwide",
  southeast: "Southeast",
  california: "California",
};
const PLACE_INFO: Record<Territory | "all", string> = {
  all: "",
  nationwide: " Nationwide is every state outside the Southeast and California, plus orders with no state.",
  southeast: " Southeast is AL, FL, GA, MS, NC, SC and TN.",
  california: "",
};
const SALES =
  "Orders synced from HubSpot, by ship date: Direct orders to stores, plus what KEHE, DSD distributors and UNFI bought from Leilo. What distributors resell to stores is not added again.";
const CHANNEL_INFO: Record<ChannelId, string> = {
  all: SALES,
  direct: "Orders stores placed with Leilo directly, from HubSpot, by ship date. Distributor purchases and free goods are left out.",
  kehe: "What KEHE's warehouses bought from Leilo, from HubSpot, by ship date. The territory is the state of the warehouse (DC), not of the stores it serves.",
  dsd: "What DSD distributors bought from Leilo, from HubSpot, by ship date. The territory is the state the order shipped to.",
  unfi: "What UNFI bought from Leilo, from HubSpot, by ship date. The territory is the state of the warehouse.",
};
const CUSTOMER_INFO =
  "Locations whose HubSpot Type is Key Customer, Mature Customer, New Customer or At Risk, by the state of the company. Past customers, prospects, and distributors and sub-distributors (by Industry Type) are not counted. HubSpot keeps no history of Type, so ARK saves the count each day and the baseline is the one saved for Dec 31.";
const REVENUE_PER_CUSTOMER_INFO =
  "The plan's number: total revenue for the year, all channels (the same as Total revenue), ÷ active customers at year end (the same count as Total customers, in LOCATIONS). It includes revenue no store is tied to, such as what KEHE and DSD distributors buy, so customers × this = total revenue. During the year it is the last 12 months of revenue ÷ today's count. The baseline is last year's revenue ÷ the count saved for Dec 31.";
const RUN_RATE_INFO =
  "What a typical store buys. It does not add up to total revenue. Each location's average monthly revenue × 12, averaged, all channels, the same figure as on the other pages. A location a year or more old counts its last 12 full months; a newer one its revenue ÷ months since its first order. Locations under 60 days, and those with no revenue in the last 12 full months, are left out. Distributors and sub-distributors (by Industry Type) are left out; their sales still count in revenue.";
const POD_INFO = `Points of distribution: one location carrying one can flavor or one kava powder flavor, plus locations that bought extract, plus locations that bought flakes. Counted from paid store orders in the last ${POD_WINDOW_DAYS} days, by the state of the store. The baseline is the same count as of Dec 31.`;

const RETENTION_INFO = {
  customers: (last: number, year: number, which: string) =>
    `Every store that bought in ${last} (${which}). The % that buy again at any point in ${year}. One order counts.${which === "any channel" ? " Switching channels still counts as kept." : ""} Distributors excluded; self-distribution stores count through their chain.`,
  revenue: (last: number, year: number) =>
    `What ${last}'s stores spend in ${year} ÷ what they spent in ${last}. New ${year} stores aren't included. Can go over 100% if kept stores buy more.`,
};

export const QUARTER_CUSTOMER_INFO =
  "Stores that bought in the 12 months before the quarter. The % that order during the quarter. Lower than annual because many stores reorder every 4–6 months.";
export const QUARTER_REVENUE_INFO = "Those stores' revenue this quarter ÷ their average quarter over the prior 12 months. 100% = keeping pace.";
export const RETENTION_PACE_INFO = "The % of last year's stores that have reordered so far this year, compared with the same date last year. KEHE and DSD sales reach ARK weeks late, so last year's side counts each distributor only through the date it has reported to this year.";

/** Metrics that count locations, so the page can say so next to the number. */
export const countsLocations = (metric: string | null) => /^(customers|ret:customers):/.test(metric ?? "");

const parts = (metric: string) => metric.split(":");
const isPlace = (value: string): value is Territory | "all" => value === "all" || (TERRITORIES as readonly string[]).includes(value);
const isChannel = (value: string): value is ChannelId => value in CHANNEL_NAMES;

/** Everything about a metric except its number. Null for an ID this file does not know. */
export function metricOption(metric: string, facts: Pick<GoalFacts, "year" | "distributors">): MetricOption | null {
  const [kind, a = "", b = ""] = parts(metric);
  const last = facts.year - 1;
  const option = (label: string, group: string, unit: GoalUnit, of: MetricKind, info: string): MetricOption => ({ id: metric, label, group, unit, kind: of, info });
  const name = (id: string) => facts.distributors.find((item) => item.id === id)?.name ?? `HubSpot company ${id}`;
  switch (kind) {
    case "rev":
      if (!isChannel(a) || !isPlace(b)) return null;
      return option(`${CHANNEL_NAMES[a]}, ${PLACE[b].toLowerCase()}`, "Revenue", "usd", "flow", CHANNEL_INFO[a] + PLACE_INFO[b]);
    case "src": {
      const source = DIRECT_SOURCES.find((item) => item.id === a);
      if (source) return option(source.label, "Direct source", "usd", "flow", `Direct orders whose Shopify tags include "${source.tag}". Synced through HubSpot, by ship date.`);
      if (a !== DIRECT_REST.id) return null;
      return option(DIRECT_REST.label, "Direct source", "usd", "flow", `Every Direct order without an ${DIRECT_SOURCES.map((item) => item.label).join(" or ")} tag: the wholesale site, orders entered by hand, and old Faire orders.`);
    }
    case "product":
      if (!["RTDs/Cans", "Kava Powders", "Kava Extract", "Kava Flakes"].includes(a)) return null;
      return option(a, "Product type", "usd", "flow", `Line-item revenue for this product type on the same orders as total revenue, sorted by SKU and product name as on the Sales overview. A few orders have no line items (about 1% of revenue), so the types add up to slightly less than total revenue.`);
    case "customers":
      return isPlace(a) ? option(`Customers, ${PLACE[a].toLowerCase()}`, "Customers and PODs", "count", "level", CUSTOMER_INFO + PLACE_INFO[a]) : null;
    case "pods":
      return isPlace(a) ? option(`PODs, ${PLACE[a].toLowerCase()}`, "Customers and PODs", "count", "level", POD_INFO + PLACE_INFO[a]) : null;
    case "rev-per-customer":
      return a === "all" ? option("Revenue per customer", "Customers and PODs", "usd", "level", REVENUE_PER_CUSTOMER_INFO) : null;
    case "avg-rev":
      if (a === "all") return option("Avg store run rate", "Customers and PODs", "usd", "level", RUN_RATE_INFO);
      if (a === "established") return option("Avg store run rate, established stores", "Customers and PODs", "usd", "level", "What a typical store open 12 or more full months buys: the same run rate for locations whose first paid order was 12 or more full months ago, their last 12 full months of revenue. New stores do not affect it. It does not add up to total revenue.");
      return null;
    case "ret":
      if ((a !== "customers" && a !== "revenue") || !(RETENTION_CHANNELS as readonly string[]).includes(b)) return null;
      return option(
        `Annual ${a === "customers" ? "customer" : "revenue"} retention${b === "all" ? "" : `, ${b}`}`,
        "Retention",
        "pct",
        "retention",
        a === "customers"
          ? RETENTION_INFO.customers(last, facts.year, b === "all" ? "any channel" : `${b} only, both years`)
          : RETENTION_INFO.revenue(last, facts.year) + (b === "all" ? "" : ` ${b} orders only.`),
      );
    case "direct":
      if (a === "day180") return option("Direct locations reordering by day 180", "Direct", "pct", "level", `Direct locations whose first Direct order was ${DAY_180_COHORT.to} to ${DAY_180_COHORT.from} days ago, so each one has had its full 180 days. The % that placed a second Direct order within ${DAY_180_COHORT.within} days of the first. Orders on the same day count once.`);
      if (a === "overdue") return option("Direct locations overdue on Reorder Radar", "Direct", "count", "level", "Direct locations on Reorder Radar that are later than 1.5 times their usual gap between orders. Stores with no order in 180 days are Past customers and not counted.");
      return null;
    case "fill":
      return a === "kehe" ? option("KEHE fill rate", "Fill rate", "pct", "rate", "Units KEHE shipped to stores ÷ units the stores ordered, across all of KEHE's weekly reports in the year so far.") : null;
    case "retailer": {
      const retailer = GOAL_RETAILERS.find((item) => item.id === a);
      if (!retailer) return null;
      if (b === "revenue") return option(`Revenue to ${retailer.label}`, "Retailers", "usd", "flow", `Paid orders of every ${retailer.label} store, all channels. Through KEHE this is what was shipped to the stores, from KEHE's weekly reports, so it runs a week or two behind.`);
      if (b === "fill") return option(`${retailer.label} fill rate`, "Fill rate", "pct", "rate", `Units KEHE shipped to ${retailer.label} stores ÷ units those stores ordered, across all weekly reports in the year so far.`);
      return null;
    }
    case "dsd": {
      const ids = a.split(",").filter((id) => /^\d+$/.test(id));
      if (!ids.length) return null;
      return option(ids.map(name).join(" + "), "DSD distributors", "usd", "flow", `What ${ids.map(name).join(" and ")} bought from Leilo: orders attached to that company in HubSpot, by ship date. Orders shipped to a state that has its own partner goal count there instead.`);
    }
    case "dsd-state":
      return /^[A-Z]{2}$/.test(a) ? option(`Any distributor shipping to ${a}`, "DSD by state", "usd", "flow", `DSD distributor purchases shipped to ${a}, whichever company buys. It starts counting with the new partner's first order.`) : null;
    case "dsd-rest":
      return a !== "all" && isPlace(a) ? option(`All other DSD, ${PLACE[a].toLowerCase()}`, "DSD by state", "usd", "flow", `DSD distributor purchases in this territory that no other distributor goal counts.${PLACE_INFO[a]}`) : null;
    default:
      return null;
  }
}

/** Every metric an admin can pick. */
export function metricOptions(facts: Pick<GoalFacts, "year" | "distributors">): MetricOption[] {
  const places = ["all", ...TERRITORIES];
  const ids = [
    ...Object.keys(CHANNEL_NAMES).flatMap((channel) => places.map((place) => `rev:${channel}:${place}`)),
    ...[...DIRECT_SOURCES, DIRECT_REST].map((source) => `src:${source.id}`),
    ...["RTDs/Cans", "Kava Powders", "Kava Extract", "Kava Flakes"].map((family) => `product:${family}`),
    ...places.map((place) => `customers:${place}`),
    ...places.map((place) => `pods:${place}`),
    "rev-per-customer:all",
    "avg-rev:all",
    "avg-rev:established",
    ...RETENTION_CHANNELS.flatMap((channel) => [`ret:customers:${channel}`, `ret:revenue:${channel}`]),
    "direct:day180",
    "direct:overdue",
    "fill:kehe",
    ...GOAL_RETAILERS.flatMap((retailer) => [`retailer:${retailer.id}:revenue`, `retailer:${retailer.id}:fill`]),
    ...TERRITORIES.map((territory) => `dsd-rest:${territory}`),
  ];
  return ids.map((id) => metricOption(id, facts)!).filter(Boolean);
}

/** The DSD companies and states some goal counts by name, so "all other" leaves them out. */
export type DsdClaims = { companies: Set<string>; states: Set<string> };

export function dsdClaims(metrics: Iterable<string | null>): DsdClaims {
  const claims: DsdClaims = { companies: new Set(), states: new Set() };
  for (const metric of metrics) {
    const [kind, a = ""] = parts(metric ?? "");
    if (kind === "dsd") for (const id of a.split(",")) claims.companies.add(id);
    if (kind === "dsd-state") claims.states.add(a);
  }
  return claims;
}

export type Reading = {
  /** All of last year (so far, until Dec 31). */
  baseline: number | null;
  /** Null when there is nothing for the goal year yet. */
  now: number | null;
  /** Last year at the same point. */
  lastSame: number | null;
  /** The day `now` runs through. */
  through: string;
  /** Flows: last year's twelve months, and both years' quarters. */
  months?: number[];
  quarters?: { now: number | null; last: number; lastSame: number | null }[];
  /** A caveat about the baseline, shown with the number. */
  note?: string;
};

const total = (rows: readonly DayValue[], from: string, to: string) => rows.reduce((sum, row) => (row.day >= from && row.day <= to ? sum + row.value : sum), 0);
const min = (a: string, b: string) => (a < b ? a : b);

function flow(rows: readonly DayValue[], facts: GoalFacts, through: string): Reading {
  const { year, started } = facts;
  const last = year - 1;
  const month = (index: number) => `${last}-${String(index + 1).padStart(2, "0")}`;
  const same = sameDayIn(last, through);
  const quarters = Array.from({ length: 4 }, (_, index) => {
    const span = (at: number) => [`${at}-${String(index * 3 + 1).padStart(2, "0")}-01`, `${at}-${String(index * 3 + 3).padStart(2, "0")}-31`] as const;
    const [from, to] = span(year);
    const [lastFrom, lastTo] = span(last);
    const begun = started && from <= through;
    return { now: begun ? total(rows, from, min(to, through)) : null, last: total(rows, lastFrom, lastTo), lastSame: begun ? total(rows, lastFrom, min(lastTo, same)) : null };
  });
  return {
    baseline: total(rows, `${last}-01-01`, `${last}-12-31`),
    now: started ? total(rows, `${year}-01-01`, through) : null,
    lastSame: started ? total(rows, `${last}-01-01`, same) : null,
    through,
    months: Array.from({ length: 12 }, (_, index) => total(rows, `${month(index)}-01`, `${month(index)}-31`)),
    quarters,
  };
}

/** KEHE reports arrive a week or two late, so these run through the last report instead of today. */
function lastReport(days: readonly { day: string }[], facts: GoalFacts) {
  const latest = days.reduce((max, row) => (row.day > max ? row.day : max), "");
  return latest >= `${facts.year}-01-01` ? min(latest, facts.today) : null;
}

function fillReading(rows: readonly FillFact[], facts: GoalFacts): Reading {
  const last = facts.year - 1;
  const rate = (from: string, to: string) => {
    let ordered = 0;
    let shipped = 0;
    for (const row of rows) {
      if (row.day < from || row.day > to) continue;
      ordered += row.ordered;
      shipped += row.shipped;
    }
    return ordered > 0 ? shipped / ordered : null;
  };
  const through = facts.started ? lastReport(rows, facts) : null;
  return {
    baseline: rate(`${last}-01-01`, `${last}-12-31`),
    now: through ? rate(`${facts.year}-01-01`, through) : null,
    lastSame: through ? rate(`${last}-01-01`, sameDayIn(last, through)) : null,
    through: through ?? facts.today,
  };
}

function level(facts: GoalFacts, read: (levels: LevelFacts) => number | null): Reading {
  return { baseline: read(facts.baseline), now: read(facts.now), lastSame: facts.yearAgo ? read(facts.yearAgo) : null, through: facts.now.day };
}

/** Why the customer baseline is not the count saved for Dec 31, when it is not. */
function customerNote(facts: GoalFacts): string | null {
  const savedOn = facts.baseline.customersSavedOn;
  if (savedOn && savedOn !== facts.baseline.day) return `No count was saved for ${facts.baseline.day}. The baseline is the last one before it, from ${savedOn}.`;
  return facts.baseline.customersFrom === "orders" ? "No count was saved for Dec 31, so the baseline is worked out from orders by ARK's own type rules, not from HubSpot Type." : null;
}

const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

/**
 * The plan's revenue per customer: all revenue ÷ active customers (LOCATIONS). Baseline: last year's revenue ÷ the
 * year-end count. During the goal year: the last 12 months of revenue ÷ today's count, which is the year's own figure
 * on Dec 31. No same-point-last-year figure: the facts start on Jan 1 of last year.
 */
function revenuePerCustomer(facts: GoalFacts): Reading {
  const last = facts.year - 1;
  const per = (revenue: number, customers: number) => (customers > 0 ? revenue / customers : null);
  const rows = facts.revenue.map((row) => ({ day: row.day, value: row.revenue }));
  // Distributor purchases arrive late, so the 12 months end at the day every channel has reported through: ending today
  // would leave out their newest weeks while counting the full weeks a year ago.
  const latest = new Map<string, string>();
  for (const row of facts.revenue) if (row.day >= `${facts.year}-01-01` && row.day > (latest.get(row.channel) ?? "")) latest.set(row.channel, row.day);
  const through = [...latest.values()].reduce((end, day) => min(end, day), min(facts.today, `${facts.year}-12-31`));
  const now = facts.started && latest.size ? per(total(rows, nextDay(sameDayIn(last, through)), through), facts.now.customers.all) : null;
  const note = customerNote(facts);
  return {
    baseline: per(total(rows, `${last}-01-01`, `${last}-12-31`), facts.baseline.customers.all),
    now,
    lastSame: null,
    through: facts.now.day,
    ...(note ? { note } : {}),
  };
}

const toDays = (rows: readonly RevenueFact[], keep: (row: RevenueFact) => boolean): DayValue[] =>
  rows.filter(keep).map((row) => ({ day: row.day, value: row.revenue }));

/** The metric's numbers. Null for an unknown ID. */
export function readMetric(metric: string, facts: GoalFacts, claims: DsdClaims): Reading | null {
  const option = metricOption(metric, facts);
  if (!option) return null;
  const [kind, a = "", b = ""] = parts(metric);
  const revenue = (keep: (row: RevenueFact) => boolean) => flow(toDays(facts.revenue, keep), facts, min(facts.today, `${facts.year}-12-31`));
  switch (kind) {
    case "rev":
      return revenue((row) => (a === "all" || row.channel === ORDER_CHANNEL[a as Exclude<ChannelId, "all">]) && (b === "all" || row.territory === b));
    case "src":
      return revenue((row) => row.source === a);
    case "product":
      return flow(facts.products.filter((row) => row.family === a), facts, min(facts.today, `${facts.year}-12-31`));
    case "dsd": {
      const ids = new Set(a.split(","));
      return revenue((row) => row.company != null && ids.has(row.company) && !claims.states.has(row.state ?? ""));
    }
    case "dsd-state":
      return revenue((row) => row.channel === "DSD" && row.state === a);
    case "dsd-rest":
      return revenue((row) => row.channel === "DSD" && row.territory === a && !claims.companies.has(row.company ?? "") && !claims.states.has(row.state ?? ""));
    case "customers": {
      const counted = level(facts, (levels) => levels.customers[a as Territory | "all"]);
      // A year-ago count worked out from orders uses other rules than today's HubSpot count, so no growth is shown.
      const reading = facts.yearAgo?.customersFrom === "orders" ? { ...counted, lastSame: null } : counted;
      const note = customerNote(facts);
      return note ? { ...reading, note } : reading;
    }
    case "rev-per-customer":
      return revenuePerCustomer(facts);
    case "pods":
      return level(facts, (levels) => levels.pods[a as Territory | "all"]);
    case "avg-rev":
      return level(facts, (levels) => (a === "all" ? levels.avgRevenue.all : levels.avgRevenue.established));
    case "direct":
      return level(facts, (levels) => (a === "day180" ? levels.day180.rate : levels.overdue));
    case "fill":
      return fillReading(facts.keheFill, facts);
    case "retailer": {
      const rows = facts.retailers[a];
      if (!rows) return null;
      if (b === "fill") return fillReading(rows.fill, facts);
      const through = facts.started ? lastReport(rows.revenue, facts) : facts.today;
      if (!through) return { ...flow(rows.revenue, { ...facts, started: false }, facts.today) };
      return flow(rows.revenue, facts, through);
    }
    case "ret": {
      const { last, current, samePoint } = facts.retention;
      const channel = b as RetentionChannel;
      const side = a as "customers" | "revenue";
      return {
        baseline: last[channel][side].rate,
        now: current?.[channel][side].rate ?? null,
        lastSame: samePoint?.[channel][side].rate ?? null,
        through: min(facts.today, `${facts.year}-12-31`),
      };
    }
    default:
      return null;
  }
}
