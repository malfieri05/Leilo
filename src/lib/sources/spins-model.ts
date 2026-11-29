import { blankToNull, includeInSpinsView, money, pick, quantity } from "@/lib/sources/fields";
import type { SpinsRowDraft } from "@/lib/sources/types";

export const SPINS_REPORT_KINDS = ["brand-rank", "item-rank", "sprouts-matrix"] as const;
export type SpinsReportKind = (typeof SPINS_REPORT_KINDS)[number];

export const SPINS_PERIOD_WEEKS = [4, 12, 24, 52] as const;
export type SpinsPeriodWeeks = (typeof SPINS_PERIOD_WEEKS)[number];

export const SPINS_SCOPES = ["competitors", "all"] as const;
export type SpinsScope = (typeof SPINS_SCOPES)[number];

/** Comparison brands Weston pulls from SPINS. Separate from the lead-generation locator list. */
export const SPINS_COMPETITOR_BRANDS = [
  "Hiyo",
  "Recess",
  "Kin Euphorics",
  "Ghia",
  "De Soi",
  "Kava Haven",
  "Melo",
  "Kaviva",
  "Brez",
  "Little Saints",
  "The NA Bev Co",
  "Parch",
  "Free AF",
  "Aplos",
  "Three Spirit",
  "Edna's",
  "Naked Life",
  "Mingle",
  "Trip",
  "Moment",
  "Mocktail Club",
  "Luna Bay",
] as const;

const COMPETITOR_KEYS = new Set(SPINS_COMPETITOR_BRANDS.map((brand) => normalizeBrandName(brand)));

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type SpinsDumpOption = {
  id: string;
  label: string;
};

export type SpinsQuery = {
  report: SpinsReportKind;
  weeks: SpinsPeriodWeeks;
  /** Sync run id for a stored dump; null means the newest dump for this report and window. */
  dump: string | null;
  scope: SpinsScope;
};

export function spinsPartnerSlug(report: SpinsReportKind, weeks: SpinsPeriodWeeks) {
  return `${report}:${weeks}w`;
}

export function reportLabel(report: SpinsReportKind) {
  if (report === "brand-rank") return "Brand Rank";
  if (report === "item-rank") return "Item Rank";
  return "Sprouts Item Matrix";
}

export function normalizeBrandName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function isLeiloBrand(value: string | null | undefined) {
  const key = normalizeBrandName(value ?? "");
  return key === "leilo" || key.startsWith("leilo ");
}

export function matchesCompetitorSet(value: string | null | undefined) {
  const key = normalizeBrandName(value ?? "");
  return key.length > 0 && COMPETITOR_KEYS.has(key);
}

export function includedInSpinsView(row: Record<string, string>) {
  return includeInSpinsView(row);
}

/** Sheet measures that do not add across items. Weight by dollar sales when a brand has more than one row. */
export function weightedSpinsMeasure(points: { weight: number; value: number | null }[]) {
  const present = points.filter(
    (point): point is { weight: number; value: number } => point.value != null && Number.isFinite(point.value),
  );
  if (present.length === 0) return null;
  const weight = present.reduce((sum, point) => sum + Math.max(point.weight, 0), 0);
  if (weight <= 0) return present.reduce((sum, point) => sum + point.value, 0) / present.length;
  return present.reduce((sum, point) => sum + point.weight * point.value, 0) / weight;
}

export function parseSpinsMeasure(value: string | null | undefined) {
  const text = value?.trim() ?? "";
  if (!text) return null;
  return money(text);
}

/** Pick the sync run to show; invalid or missing ids fall back to the newest dump. */
export function resolveSpinsDumpId(requested: string | null, dumps: readonly { id: string }[]) {
  if (dumps.length === 0) return null;
  if (requested && dumps.some((dump) => dump.id === requested)) return requested;
  return dumps[0].id;
}

/** Label a monthly data dump for filters (prefer date in the Drive filename, else sync time). */
export function spinsDumpLabel(finishedAt: string | null, driveFileName: string | null) {
  const fromName = driveFileName ? parseDumpDateFromFileName(driveFileName) : null;
  if (fromName) return fromName;
  if (finishedAt) return formatDumpCalendarDay(finishedAt);
  return "Data dump";
}

export function parseSpinsQuery(input: Record<string, string | string[] | undefined>): SpinsQuery {
  const report = oneOf(one(input.report), SPINS_REPORT_KINDS, "brand-rank");
  const weeks = oneOf(Number(one(input.weeks)), SPINS_PERIOD_WEEKS, 12);
  const scope = oneOf(one(input.scope), SPINS_SCOPES, "competitors");
  const dumpRaw = one(input.dump).trim();
  const dump = UUID_RE.test(dumpRaw) ? dumpRaw : null;
  return { report, weeks, dump, scope };
}

export function spinsQueryString(
  query: SpinsQuery,
  patch: Partial<SpinsQuery> = {},
  latestDumpId: string | null = null,
) {
  const next: SpinsQuery = { ...query, ...patch };
  const params = new URLSearchParams();
  if (next.report !== "brand-rank") params.set("report", next.report);
  if (next.weeks !== 12) params.set("weeks", String(next.weeks));
  if (next.dump && next.dump !== latestDumpId) params.set("dump", next.dump);
  if (next.scope !== "competitors") params.set("scope", next.scope);
  const text = params.toString();
  return text ? `?${text}` : "";
}

export function normalizeSpinsRow(
  row: Record<string, string>,
  meta: { reportKind: SpinsReportKind; periodWeeks: SpinsPeriodWeeks },
): SpinsRowDraft {
  const dollars = money(pick(row, ["dollar sales", "sales dollars", "dollars", "$", "revenue", "amount", "total $", "total"]));
  const unitsText = pick(row, ["unit sales", "units", "unit qty", "qty"]);
  const rankText = pick(row, ["rank", "brand rank", "item rank"]);
  const dollarsPct = percent(pick(row, ["dollar sales % chg", "dollars % chg", "$ % chg", "dollar % chg", "% chg"]));
  const unitsPct = percent(pick(row, ["unit sales % chg", "units % chg", "unit % chg"]));
  return {
    reportKind: meta.reportKind,
    periodWeeks: meta.periodWeeks,
    brand: blankToNull(pick(row, ["brand", "brand name", "manufacturer"])),
    itemLabel: blankToNull(pick(row, ["item", "item description", "description", "product description", "product"])),
    upc: blankToNull(pick(row, ["upc", "upc code", "gtin"])),
    retailer: blankToNull(pick(row, ["retailer", "banner", "account", "chain", "store name", "store"])),
    geography: blankToNull(pick(row, ["geography", "state", "market", "region"])),
    dollars,
    units: unitsText.trim() ? quantity(unitsText) : null,
    rank: rankText.trim() ? integer(rankText) : null,
    dollarsPct,
    unitsPct,
    included: includeInSpinsView(row),
    payload: row,
  };
}

function percent(value: string) {
  const cleaned = value.replace(/[%\s,]/g, "").replace(/^\((.*)\)$/, "-$1");
  if (!cleaned) return null;
  const amount = Number(cleaned);
  return Number.isFinite(amount) ? amount : null;
}

function integer(value: string) {
  const amount = quantity(value);
  if (amount === null) return null;
  return Math.trunc(amount);
}

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? (value[0] ?? "") : (value ?? "");
}

function oneOf<T extends string | number>(value: string | number, allowed: readonly T[], fallback: T) {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

/** ISO day for ordering dumps. Filename drop date wins over sync time. */
export function spinsDumpSortKey(finishedAt: string | null, driveFileName: string | null) {
  const fromName = driveFileName ? parseDumpDateIso(driveFileName) : null;
  if (fromName) return fromName;
  if (!finishedAt) return "";
  const date = new Date(finishedAt);
  if (Number.isNaN(date.getTime())) return finishedAt;
  return date.toISOString();
}

function parseDumpDateFromFileName(name: string) {
  const iso = parseDumpDateIso(name);
  if (!iso) return null;
  const [year, month, day] = iso.split("-").map(Number);
  return `${month}-${day}-${String(year).slice(-2)}`;
}

function parseDumpDateIso(name: string) {
  const slash = name.match(/(?:^|[^\d])(\d{1,2})\/(\d{1,2})\/(\d{2,4})(?:[^\d]|$)/);
  if (slash) return isoFromParts(Number(slash[1]), Number(slash[2]), Number(slash[3]));
  const dashed = name.match(/(?:^|[^\d])(\d{1,2})-(\d{1,2})-(\d{2,4})(?:[^\d]|$)/);
  if (dashed) return isoFromParts(Number(dashed[1]), Number(dashed[2]), Number(dashed[3]));
  return null;
}

function isoFromParts(month: number, day: number, year: number) {
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const fullYear = year < 100 ? 2000 + year : year;
  const stamp = new Date(Date.UTC(fullYear, month - 1, day));
  if (stamp.getUTCFullYear() !== fullYear || stamp.getUTCMonth() !== month - 1 || stamp.getUTCDate() !== day) return null;
  return stamp.toISOString().slice(0, 10);
}

function formatDumpCalendarDay(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    day: "numeric",
    year: "2-digit",
    timeZone: "America/Chicago",
  }).formatToParts(date);
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  const year = parts.find((part) => part.type === "year")?.value;
  if (!month || !day || !year) return value;
  return `${Number(month)}-${Number(day)}-${year}`;
}
