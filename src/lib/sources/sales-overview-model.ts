export const SOUTHEAST_STATES = ["FL", "GA", "SC", "NC", "MS", "TN", "AL"] as const;

export const channelKeys = ["all", "direct", "dsd", "kehe", "unfi"] as const;
export type ChannelKey = (typeof channelKeys)[number];

export const regionKeys = ["nationwide", "california", "southeast"] as const;
export type RegionKey = (typeof regionKeys)[number];

export const quarterKeys = ["q1", "q2", "q3", "q4"] as const;
export type QuarterKey = (typeof quarterKeys)[number];
export const rangeKeys = ["mtd", "qtd", "ytd", "all", "custom", ...quarterKeys] as const;
export type RangeKey = (typeof rangeKeys)[number];
/** The first year with orders; the quarter year picker starts here. */
export const FIRST_SALES_YEAR = 2022;
/** Legacy URL value; parseSalesQuery maps it to ytd (still has YoY compare dates). */
const LEGACY_RANGE_KEYS = ["ytd-vs"] as const;

export const segmentKeys = ["industry", "customer"] as const;
export type SegmentKey = (typeof segmentKeys)[number];

export const tierBandIds = ["top15", "top30"] as const;
export type TierBandId = (typeof tierBandIds)[number];

export const cohortIds = [
  "lifetime",
  "active",
  "at-risk",
  "past",
  "prospects",
  "ordered",
  "one-two",
  "three-plus",
  "year-recent",
  "two-year",
] as const;
export type CohortId = (typeof cohortIds)[number];

export const productFamilies = ["RTDs/Cans", "Kava Extract", "Kava Flakes", "Kava Powders", "Unmapped"] as const;
export type ProductFamily = (typeof productFamilies)[number];

/** URL value for a blank Industry Type or Customer Type inside tier bands. */
export const BLANK_SEGMENT = "__blank__";

export type SalesQuery = {
  channel: ChannelKey;
  region: RegionKey;
  range: RangeKey;
  from: string | null;
  to: string | null;
  /** The year of a Q1 to Q4 period. Null for every other period. */
  year: number | null;
  segment: SegmentKey;
  segmentValue: string;
  cohort: CohortId | null;
  tier: TierBandId | null;
  partner: string | null;
};

export type ResolvedPeriod = {
  key: RangeKey;
  label: string;
  from: string | null;
  to: string | null;
  compareFrom: string | null;
  compareTo: string | null;
};

export type TierAccount = {
  id: string;
  name: string;
  revenue: number;
  revenue12m: number;
  revenue90d: number;
  /** Can and Kava powder PODs (flavors carried), and Kava extract and flakes PODs (locations), in the last 90 days. Never added together. */
  canPods90: number;
  mixPods90: number;
  extractPods90: number;
  flakesPods90: number;
  cansUnreported90: boolean;
  city: string | null;
  state: string | null;
  industryType?: string | null;
  customerType?: string | null;
  accountStatus?: string | null;
  /** Stores rolled into this row. Location rows are 1. */
  locationCount?: number;
};

export type TierBand = {
  id: TierBandId;
  label: string;
  accounts: TierAccount[];
  revenue: number;
  share: number;
};

/** A band's heading, without its rows. */
export type TierBandSummary = Omit<TierBand, "accounts"> & { count: number };

export type TierSummary = { options: string[]; accounts: TierBandSummary[]; locations: TierBandSummary[] };

/** Cumulative tops of the period-ranked list (Top 30% includes Top 15%). */
const BANDS: { id: TierBandId; label: string; fraction: number }[] = [
  { id: "top15", label: "Top 15%", fraction: 0.15 },
  { id: "top30", label: "Top 30%", fraction: 0.3 },
];

export function todayIso(now = new Date(), timeZone = "America/Los_Angeles") {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(iso: string, days: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function shiftYears(iso: string, years: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const targetYear = year + years;
  const lastDay = new Date(Date.UTC(targetYear, month, 0)).getUTCDate();
  return `${targetYear}-${pad(month)}-${pad(Math.min(day, lastDay))}`;
}

export function regionStates(region: RegionKey) {
  if (region === "california") return ["CA"];
  if (region === "southeast") return [...SOUTHEAST_STATES];
  return null;
}

export function regionLabel(region: RegionKey) {
  if (region === "california") return "California";
  if (region === "southeast") return "Southeast";
  return "Nationwide";
}

export function productFamily(sku: string | null, title: string | null): ProductFamily {
  const code = sku?.trim() ?? "";
  const blob = `${code} ${title ?? ""}`.toLowerCase();
  if (/\bflakes?\b/.test(blob)) return "Kava Flakes";
  if (/\bpowders?\b/.test(blob) || /\bdrink\s?mix/.test(blob)) return "Kava Powders";
  if (/\bextract\b/.test(blob)) return "Kava Extract";
  if (/\bsticks?\b/.test(blob) || /-stick\b/.test(blob)) return "Kava Powders";
  if (/\b(shot|shots|bottle|bottles)\b/.test(blob) || /\b2\s?oz\b/.test(blob)) return "Unmapped";
  if (
    /\b(can|cans|carton|cartons|rtd|tonic)\b/.test(blob) ||
    /\b\d+\s?oz\b/.test(blob) ||
    /\b(\d+-)?packs?\b/.test(blob) ||
    /^fg-(01|04|12|36|72)-/i.test(code)
  ) {
    return "RTDs/Cans";
  }
  return "Unmapped";
}

export function assignTiers(accounts: TierAccount[]): TierBand[] {
  const ranked = accounts
    .filter((account) => account.revenue > 0)
    .sort((a, b) => b.revenue - a.revenue || a.name.localeCompare(b.name));
  const total = ranked.reduce((sum, account) => sum + account.revenue, 0);
  const n = ranked.length;
  return BANDS.map((band) => {
    const take = n === 0 ? 0 : Math.min(n, Math.ceil(n * band.fraction));
    const rows = ranked.slice(0, take);
    const revenue = rows.reduce((sum, account) => sum + account.revenue, 0);
    return {
      id: band.id,
      label: band.label,
      accounts: rows,
      revenue,
      share: total === 0 ? 0 : revenue / total,
    };
  });
}

/** The unfiltered bands and the industry filter, computed on the server so the rows can wait until a band opens. */
export function tierSummary(accounts: TierAccount[], locations: TierAccount[]): TierSummary {
  const summarize = (rows: TierAccount[]) =>
    assignTiers(rows).map(({ accounts: ranked, ...band }) => ({ ...band, count: ranked.length }));
  return {
    options: industryFilterOptions([...accounts, ...locations]),
    accounts: summarize(accounts),
    locations: summarize(locations),
  };
}

/** Multi-select industry filter. Empty selection = all industries (distributors already excluded upstream). */
export function matchesIndustryFilter(account: TierAccount, selected: string[]) {
  if (selected.length === 0) return true;
  const value = account.industryType?.trim() || "";
  if (!value) return selected.includes(BLANK_SEGMENT);
  return selected.includes(value);
}

export function industryFilterOptions(accounts: TierAccount[]) {
  const values = new Set<string>();
  for (const account of accounts) {
    const value = account.industryType?.trim() || "";
    values.add(value || BLANK_SEGMENT);
  }
  return [...values].sort((a, b) => segmentLabel(a).localeCompare(segmentLabel(b)));
}

export function parseSalesQuery(
  input: Record<string, string | string[] | undefined>,
  now = new Date(),
): { query: SalesQuery; period: ResolvedPeriod; today: string } {
  const today = todayIso(now);
  const region = oneOf(one(input.region), regionKeys, "nationwide");
  const rawRange = one(input.range).trim().toLowerCase();
  const requested = LEGACY_RANGE_KEYS.includes(rawRange as (typeof LEGACY_RANGE_KEYS)[number])
    ? "ytd"
    : oneOf(rawRange, rangeKeys, "ytd");
  const from = validIso(one(input.from));
  const to = validIso(one(input.to));
  const currentYear = Number(today.slice(0, 4));
  const yearRaw = Number(one(input.year));
  const quarterYear =
    Number.isInteger(yearRaw) && yearRaw >= FIRST_SALES_YEAR && yearRaw <= currentYear ? yearRaw : currentYear;
  let range: RangeKey = requested === "custom" && from && to ? "custom" : requested === "custom" ? "ytd" : requested;
  // A quarter that has not started yet has no days to show, so it opens the current quarter.
  if (isQuarterKey(range) && quarterStart(quarterYear, range) > today) range = "qtd";
  const segment = oneOf(one(input.segment), segmentKeys, "industry");
  const segmentValue = one(input.segmentValue).trim();
  const cohort = oneOfOrNull(one(input.cohort), cohortIds);
  const tier = oneOfOrNull(one(input.tier), tierBandIds);
  const channel = oneOf(one(input.channel), channelKeys, "all");
  const partnerRaw = one(input.partner).trim() || null;
  const partner = channel === "dsd" ? partnerRaw : null;
  const query: SalesQuery = {
    channel,
    region,
    range,
    from: range === "custom" ? from : null,
    to: range === "custom" ? to : null,
    year: isQuarterKey(range) ? quarterYear : null,
    segment,
    segmentValue,
    cohort,
    tier,
    partner,
  };
  return { query, period: resolvePeriod(query, today), today };
}

export function resolvePeriod(query: SalesQuery, today: string): ResolvedPeriod {
  if (query.range === "all") {
    return { key: "all", label: "All time", from: null, to: null, compareFrom: null, compareTo: null };
  }
  if (query.range === "custom" && query.from && query.to) {
    const [from, to] = query.from <= query.to ? [query.from, query.to] : [query.to, query.from];
    return {
      key: "custom",
      label: formatSpan(from, to),
      from,
      to,
      compareFrom: shiftYears(from, -1),
      compareTo: shiftYears(to, -1),
    };
  }
  if (isQuarterKey(query.range)) {
    const year = query.year ?? Number(today.slice(0, 4));
    const from = quarterStart(year, query.range);
    const end = quarterEnd(year, query.range);
    // The quarter still running stops at today, like YTD, and compares with the same dates last year.
    const to = end > today ? today : end;
    return {
      key: query.range,
      label: quarterLabel(query.range, year),
      from,
      to,
      compareFrom: shiftYears(from, -1),
      compareTo: shiftYears(to, -1),
    };
  }
  const [year, month] = today.split("-");
  const key: RangeKey = query.range === "mtd" ? "mtd" : query.range === "qtd" ? "qtd" : "ytd";
  const from = key === "mtd" ? `${year}-${month}-01` : key === "qtd" ? currentQuarterStart(today) : `${year}-01-01`;
  return {
    key,
    label: key === "mtd" ? "MTD" : key === "qtd" ? "QTD" : "YTD",
    from,
    to: today,
    compareFrom: shiftYears(from, -1),
    compareTo: shiftYears(today, -1),
  };
}

export function salesQueryString(query: SalesQuery, patch: Partial<SalesQuery> = {}) {
  const next: SalesQuery = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.region !== "nationwide") params.set("region", next.region);
  if (next.range !== "ytd") params.set("range", next.range);
  if (next.range === "custom" && next.from && next.to) {
    params.set("from", next.from);
    params.set("to", next.to);
  }
  if (isQuarterKey(next.range) && next.year) params.set("year", String(next.year));
  if (next.segment !== "industry") params.set("segment", next.segment);
  if (next.segmentValue) params.set("segmentValue", next.segmentValue);
  if (next.cohort) params.set("cohort", next.cohort);
  if (next.tier) params.set("tier", next.tier);
  if (next.partner) params.set("partner", next.partner);
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** Best-effort city from a comma-separated Shopify shipping address. */
export function cityFromAccountAddress(address: string | null | undefined) {
  const parts = (address ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length < 2) return null;
  const candidate = parts.length >= 3 ? parts[parts.length - 2] : parts[0];
  const cleaned = candidate.replace(/\s+[A-Z]{2}(\s+[\d-]+)?$/i, "").trim();
  return cleaned || candidate;
}

export function segmentLabel(value: string) {
  if (!value) return "All";
  if (value === BLANK_SEGMENT) return "Needs a type";
  return value;
}

export function matchesSegment(account: TierAccount, query: Pick<SalesQuery, "segment" | "segmentValue">) {
  if (!query.segmentValue) return true;
  const value = query.segment === "industry" ? account.industryType : account.customerType;
  if (query.segmentValue === BLANK_SEGMENT) return !value;
  return value === query.segmentValue;
}

export function segmentOptions(accounts: TierAccount[], segment: SalesQuery["segment"]) {
  const values = new Set<string>();
  for (const account of accounts) {
    const value = segment === "industry" ? account.industryType : account.customerType;
    values.add(value ?? BLANK_SEGMENT);
  }
  return [...values].sort((a, b) => segmentLabel(a).localeCompare(segmentLabel(b)));
}

export function cohortTitle(id: CohortId) {
  switch (id) {
    case "lifetime":
      return "Lifetime locations";
    case "active":
      return "Active accounts";
    case "at-risk":
      return "At Risk accounts";
    case "past":
      return "Past customers";
    case "prospects":
      return "Prospects";
    case "ordered":
      return "Accounts that ordered";
    case "one-two":
      return "1–2 orders, no reorder";
    case "three-plus":
      return "3+ orders in period";
    case "year-recent":
      return "Reordered after period";
    case "two-year":
      return "Two-year buyers (legacy)";
  }
}

export function isQuarterKey(value: string): value is QuarterKey {
  return (quarterKeys as readonly string[]).includes(value);
}

/** First day of a calendar quarter. */
export function quarterStart(year: number, quarter: QuarterKey) {
  return `${year}-${pad(quarterKeys.indexOf(quarter) * 3 + 1)}-01`;
}

/** Last day of a calendar quarter. */
export function quarterEnd(year: number, quarter: QuarterKey) {
  const lastMonth = quarterKeys.indexOf(quarter) * 3 + 3;
  const lastDay = new Date(Date.UTC(year, lastMonth, 0)).getUTCDate();
  return `${year}-${pad(lastMonth)}-${pad(lastDay)}`;
}

/** The calendar quarter a date falls in. */
export function quarterOf(iso: string): QuarterKey {
  return quarterKeys[Math.floor((Number(iso.slice(5, 7)) - 1) / 3)];
}

export function currentQuarterStart(today: string) {
  return quarterStart(Number(today.slice(0, 4)), quarterOf(today));
}

export function quarterLabel(quarter: QuarterKey, year: number) {
  return `${quarter.toUpperCase()} ${year}`;
}

/** The period as a file-name piece: "ytd", "q3-2025" or "2026-01-01-to-2026-03-31". */
export function periodSlug(query: Pick<SalesQuery, "range" | "from" | "to" | "year">) {
  if (query.range === "custom" && query.from && query.to) return `${query.from}-to-${query.to}`;
  if (isQuarterKey(query.range) && query.year) return `${query.range}-${query.year}`;
  return query.range;
}

/** Years the quarter picker offers, newest first. */
export function quarterYears(today: string) {
  const years: number[] = [];
  for (let year = Number(today.slice(0, 4)); year >= FIRST_SALES_YEAR; year -= 1) years.push(year);
  return years;
}

export function formatSpan(from: string, to: string) {
  return `${formatDay(from)} – ${formatDay(to)}`;
}

export function formatShortSpan(from: string, to: string) {
  return `${formatShortDay(from)} to ${formatShortDay(to)}`;
}

export function headerPeriodLabel(period: ResolvedPeriod) {
  if (period.key === "custom" && period.from && period.to) return formatShortSpan(period.from, period.to);
  return period.label;
}

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function formatShortDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return `${month}/${day}/${String(year).slice(-2)}`;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function one(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function oneOf<T extends string>(value: string, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function oneOfOrNull<T extends string>(value: string, allowed: readonly T[]): T | null {
  return allowed.includes(value as T) ? (value as T) : null;
}

function validIso(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return value;
}
