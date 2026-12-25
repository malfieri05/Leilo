import {
  isQuarterKey,
  parseSalesQuery,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import {
  DIRECTORY_STATUSES,
  DISTRIBUTOR_STATUSES,
  type DirectoryFilters,
  type DirectoryLevel,
  type DirectoryScope,
  type DirectoryStatus,
  type DistributorFilters,
  type DistributorKind,
  type DistributorStatus,
} from "@/lib/directory/types";

export type SearchInput = Record<string, string | string[] | undefined>;

export const PAGE_SIZES = [25, 50, 100] as const;

export const ACCOUNT_SORTS = [
  "name",
  "industry",
  "status",
  "locations",
  "penetration",
  "lastOrder",
  "revenue",
  "runRate",
  "change",
  "skus",
  "mixPods",
  "extractPods",
  "flakesPods",
] as const;

export const LOCATION_SORTS = [
  "name",
  "account",
  "industry",
  "status",
  "state",
  "lastOrder",
  "revenue",
  "runRate",
  "change",
  "skus",
  "mixPods",
  "extractPods",
  "flakesPods",
] as const;

export const DISTRIBUTOR_SORTS = [
  "name",
  "kind",
  "status",
  "territory",
  "accounts",
  "locations",
  "salesTo",
  "salesThrough",
  "change",
  "skus",
  "mixPods",
  "extractPods",
  "flakesPods",
  "canVelocity",
  "powderVelocity",
  "fillRate",
  "firstOrder",
  "lastOrder",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string | null | undefined): value is string {
  return Boolean(value && UUID.test(value));
}

export function one(value: string | string[] | undefined) {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function list(value: string | string[] | undefined) {
  return one(value)
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

/** Global Region and Period, parsed exactly as the sales pages parse them. */
export function parseDirectoryScope(
  input: SearchInput,
  now = new Date(),
): { scope: DirectoryScope; query: SalesQuery; period: ResolvedPeriod } {
  const { query, period, today } = parseSalesQuery({ ...input, channel: "all" }, now);
  const asOf = period.to && period.to < today ? period.to : today;
  return {
    query,
    period,
    scope: {
      region: query.region,
      range: query.range,
      periodLabel: period.label,
      from: period.from,
      to: period.to,
      compareFrom: period.compareFrom,
      compareTo: period.compareTo,
      today,
      asOf,
    },
  };
}

export function parseDirectoryLevel(input: SearchInput): DirectoryLevel {
  return one(input.level) === "locations" ? "locations" : "accounts";
}

export function parseDirectoryFilters(input: SearchInput, level: DirectoryLevel): DirectoryFilters {
  const sorts: readonly string[] = level === "accounts" ? ACCOUNT_SORTS : LOCATION_SORTS;
  const sortRaw = one(input.sort);
  const sort = sorts.includes(sortRaw) ? sortRaw : "revenue";
  const dirRaw = one(input.dir);
  const dir = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : sort === "name" ? "asc" : "desc";
  const lastOrder = one(input.lastOrder);
  const structure = one(input.structure);
  const size = Number(one(input.size));
  const page = Math.floor(Number(one(input.page)));
  const accountId = one(input.account);
  return {
    q: one(input.q).trim().slice(0, 120),
    industry: list(input.industry),
    status: list(input.status).filter((value): value is DirectoryStatus =>
      (DIRECTORY_STATUSES as readonly string[]).includes(value),
    ),
    through: list(input.through).map((value) => value.toLowerCase()),
    state: one(input.state).trim().toUpperCase().slice(0, 2),
    owner: one(input.owner).trim().slice(0, 80),
    lastOrderWithin: (["30", "60", "90", "180", "365"] as const).includes(lastOrder as never)
      ? (lastOrder as DirectoryFilters["lastOrderWithin"])
      : "",
    lastOrderFrom: isoDate(one(input.lastFrom)),
    lastOrderTo: isoDate(one(input.lastTo)),
    structure: level === "accounts" && (structure === "single" || structure === "multi") ? structure : "",
    accountId: isUuid(accountId) ? accountId : null,
    overdue: one(input.overdue) === "1",
    sort,
    dir,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 50,
  };
}

function isoDate(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : "";
}

export function parseDistributorFilters(input: SearchInput): DistributorFilters {
  const wanted = list(input.status);
  const statuses: DistributorStatus[] = DISTRIBUTOR_STATUSES.filter(
    (status) => wanted.includes("all") || wanted.includes(status),
  );
  const kinds = list(input.kind).filter((value): value is DistributorKind =>
    value === "dsd" || value === "kehe" || value === "unfi" || value === "other",
  );
  const sortRaw = one(input.sort);
  const sort = (DISTRIBUTOR_SORTS as readonly string[]).includes(sortRaw) ? sortRaw : "salesThrough";
  const dirRaw = one(input.dir);
  const dir = dirRaw === "asc" || dirRaw === "desc" ? dirRaw : sort === "name" ? "asc" : "desc";
  const size = Number(one(input.size));
  const page = Math.floor(Number(one(input.page)));
  return {
    q: one(input.q).trim().slice(0, 120),
    // The status toggle defaults to Active. "all" means every status.
    status: statuses.length ? statuses : ["active"],
    kind: kinds,
    state: one(input.state).trim().toUpperCase().slice(0, 2),
    owner: one(input.owner).trim().slice(0, 80),
    sort,
    dir,
    page: Number.isFinite(page) && page > 0 ? page : 1,
    pageSize: (PAGE_SIZES as readonly number[]).includes(size) ? size : 50,
  };
}

/** Query string that reproduces a view, for links and Export "Copy link". Defaults are left out. */
export function directoryQueryString(
  scopeQuery: Pick<SalesQuery, "region" | "range" | "from" | "to"> & { year?: number | null },
  level: DirectoryLevel | null,
  filters: Partial<DirectoryFilters> | null,
) {
  const params = new URLSearchParams();
  if (scopeQuery.region !== "nationwide") params.set("region", scopeQuery.region);
  if (scopeQuery.range !== "ytd") params.set("range", scopeQuery.range);
  if (scopeQuery.range === "custom" && scopeQuery.from && scopeQuery.to) {
    params.set("from", scopeQuery.from);
    params.set("to", scopeQuery.to);
  }
  if (isQuarterKey(scopeQuery.range) && scopeQuery.year) params.set("year", String(scopeQuery.year));
  if (level === "locations") params.set("level", "locations");
  if (filters) {
    if (filters.q) params.set("q", filters.q);
    if (filters.industry?.length) params.set("industry", filters.industry.join(","));
    if (filters.status?.length) params.set("status", filters.status.join(","));
    if (filters.through?.length) params.set("through", filters.through.join(","));
    if (filters.state) params.set("state", filters.state);
    if (filters.owner) params.set("owner", filters.owner);
    if (filters.lastOrderWithin) params.set("lastOrder", filters.lastOrderWithin);
    if (filters.lastOrderFrom) params.set("lastFrom", filters.lastOrderFrom);
    if (filters.lastOrderTo) params.set("lastTo", filters.lastOrderTo);
    if (filters.structure) params.set("structure", filters.structure);
    if (filters.accountId) params.set("account", filters.accountId);
    if (filters.overdue) params.set("overdue", "1");
    if (filters.sort && filters.sort !== "revenue") params.set("sort", filters.sort);
    if (filters.dir && filters.sort) {
      const natural = filters.sort === "name" ? "asc" : "desc";
      if (filters.dir !== natural) params.set("dir", filters.dir);
    }
    if (filters.page && filters.page > 1) params.set("page", String(filters.page));
    if (filters.pageSize && filters.pageSize !== 50) params.set("size", String(filters.pageSize));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/** First value of a search param, or null. */
export function firstParam(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}
