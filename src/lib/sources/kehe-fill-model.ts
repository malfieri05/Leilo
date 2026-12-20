import { accountRollupKey } from "@/lib/sources/account-hierarchy";
import { fillRate, industryBucket } from "@/lib/sources/kehe-model";
import { normalizeStateCode, stateDisplayName } from "@/lib/sources/landed-state";

/** One store, one KEHE report week. Dollars already summed if two orders share that week. */
export type KeheStoreWeek = {
  accountId: string;
  externalId: string;
  name: string;
  industryType: string | null;
  ownerName: string | null;
  state: string | null;
  parentAccountId: string | null;
  chainName: string | null;
  parentName: string | null;
  reportWeek: string;
  ordered: number;
  shipped: number;
};

export type FillWindow = {
  ordered: number;
  shipped: number;
  fill: number | null;
};

export type FillHeadline = FillWindow & {
  key: "latest" | "weeks13" | "ytd" | "all";
  from: string | null;
  to: string | null;
};

export type FillBreakdownRow = FillWindow & {
  key: string;
  label: string;
  zeroWeeks: number;
};

export type FillStoreRow = FillWindow & {
  accountId: string;
  externalId: string;
  name: string;
  zeroWeeks: number;
};

export type FillWeekPoint = FillWindow & { week: string };

export type KeheFillReport = {
  latestWeek: string | null;
  period: FillWindow;
  headlines: {
    latest: FillHeadline;
    weeks13: FillHeadline;
    ytd: FillHeadline;
    allTime: FillHeadline;
  };
  weeks: FillWeekPoint[];
  chains: FillBreakdownRow[];
  industries: FillBreakdownRow[];
  owners: FillBreakdownRow[];
  states: FillBreakdownRow[];
  lowest: FillStoreRow[];
  streaks: FillStoreRow[];
  store: {
    accountId: string;
    name: string;
    externalId: string;
    weeks: FillWeekPoint[];
  } | null;
};

const LOWEST_CAP = 100; // shortcut: 100 lowest stores, raise if the full list is needed
const STREAK_CAP = 100; // shortcut: 100 streak stores, raise if the full list is needed
const STREAK_GAP_DAYS = 8;

export function buildKeheFill(
  rows: KeheStoreWeek[],
  period: { from: string | null; to: string | null },
  today: string,
  storeId: string | null,
): KeheFillReport {
  const all = collapse(rows);
  const weeks = uniqueWeeks(all);
  const latestWeek = weeks.at(-1) ?? null;
  const last13 = new Set(weeks.slice(-13));
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const periodRows = all.filter((row) => inSpan(row.reportWeek, period.from, period.to));
  const headlines = {
    latest: headline("latest", all.filter((row) => row.reportWeek === latestWeek), latestWeek, latestWeek),
    weeks13: headline(
      "weeks13",
      all.filter((row) => last13.has(row.reportWeek)),
      weeks.slice(-13)[0] ?? null,
      latestWeek,
    ),
    ytd: headline(
      "ytd",
      all.filter((row) => latestWeek != null && row.reportWeek >= yearStart && row.reportWeek <= latestWeek),
      yearStart,
      latestWeek,
    ),
    allTime: headline("all", all, null, null),
  };
  const storeWeeks = groupBy(periodRows, (row) => row.accountId);
  const stores = [...storeWeeks.values()].map(storeRow);
  const parents = parentIds(periodRows);
  return {
    latestWeek,
    period: sumFill(periodRows),
    headlines,
    weeks: weekPoints(periodRows),
    chains: breakdown(
      periodRows.filter((row) => !parents.has(row.accountId)),
      (row) => ({
        key: accountRollupKey({
          id: row.accountId,
          parentAccountId: row.parentAccountId,
          chainName: row.chainName,
        }),
        label: row.parentName?.trim() || row.chainName?.trim() || row.name,
      }),
    ),
    industries: breakdown(periodRows, (row) => {
      const label = industryBucket(row.industryType);
      return { key: label, label };
    }),
    owners: breakdown(periodRows, (row) => {
      const label = salesTerritory(row.ownerName);
      return { key: label, label };
    }),
    states: breakdown(periodRows, (row) => fillState(row.state), "fill"),
    lowest: stores
      .filter((row) => row.ordered >= 100 && row.fill != null)
      .sort((a, b) => (a.fill ?? 1) - (b.fill ?? 1) || b.ordered - a.ordered || a.name.localeCompare(b.name))
      .slice(0, LOWEST_CAP),
    streaks: stores
      .filter((row) => hasZeroStreak(storeWeeks.get(row.accountId) ?? []))
      .sort((a, b) => b.zeroWeeks - a.zeroWeeks || a.name.localeCompare(b.name))
      .slice(0, STREAK_CAP),
    store: storeHistory(all, periodRows, storeId),
  };
}

export function sumFill(rows: { ordered: number; shipped: number }[]): FillWindow {
  let ordered = 0;
  let shipped = 0;
  for (const row of rows) {
    ordered += row.ordered;
    shipped += row.shipped;
  }
  ordered = roundMoney(ordered);
  shipped = roundMoney(shipped);
  return { ordered, shipped, fill: fillRate(shipped, ordered) };
}

export function hasZeroStreak(weeks: { reportWeek: string; ordered: number; shipped: number }[]) {
  const zeros = weeks
    .filter((week) => isZeroFill(week.ordered, week.shipped))
    .map((week) => week.reportWeek)
    .sort();
  for (let index = 1; index < zeros.length; index += 1) {
    if (daysBetween(zeros[index - 1]!, zeros[index]!) <= STREAK_GAP_DAYS) return true;
  }
  return false;
}

function headline(
  key: FillHeadline["key"],
  rows: KeheStoreWeek[],
  from: string | null,
  to: string | null,
): FillHeadline {
  return { key, ...sumFill(rows), from, to };
}

function weekPoints(rows: KeheStoreWeek[]): FillWeekPoint[] {
  return uniqueWeeks(rows).map((week) => ({
    week,
    ...sumFill(rows.filter((row) => row.reportWeek === week)),
  }));
}

function breakdown(
  rows: KeheStoreWeek[],
  keyOf: (row: KeheStoreWeek) => { key: string; label: string },
  sort: "ordered" | "fill" = "ordered",
): FillBreakdownRow[] {
  const groups = new Map<string, { label: string; rows: KeheStoreWeek[] }>();
  for (const row of rows) {
    const { key, label } = keyOf(row);
    const group = groups.get(key) ?? { label, rows: [] };
    group.rows.push(row);
    groups.set(key, group);
  }
  return [...groups.entries()]
    .map(([key, group]) => ({
      key,
      label: group.label,
      ...sumFill(group.rows),
      zeroWeeks: group.rows.filter((row) => isZeroFill(row.ordered, row.shipped)).length,
    }))
    .sort((a, b) =>
      sort === "fill"
        ? (a.fill ?? 2) - (b.fill ?? 2) || b.ordered - a.ordered || a.label.localeCompare(b.label)
        : b.ordered - a.ordered || a.label.localeCompare(b.label),
    );
}

/** One row per state. "TX" and "Texas" are the same state. */
function fillState(state: string | null | undefined) {
  const raw = state?.trim() || "";
  if (!raw) return { key: "Unknown", label: "Unknown" };
  const code = normalizeStateCode(raw);
  if (!code) return { key: raw, label: raw };
  return { key: code, label: stateDisplayName(raw) };
}

/** Documented sales territories. The card shows the territory, not the rep. */
export function salesTerritory(ownerName: string | null | undefined) {
  const owner = ownerName?.trim() || "";
  if (!owner) return "Unassigned";
  if (owner === "James Boyce") return "California";
  if (owner === "Zak Burke") return "Southeast";
  if (owner === "Weston Porter") return "All other states";
  return owner;
}

function storeRow(list: KeheStoreWeek[]): FillStoreRow {
  const first = list[0]!;
  return {
    accountId: first.accountId,
    externalId: first.externalId,
    name: first.name,
    ...sumFill(list),
    zeroWeeks: list.filter((row) => isZeroFill(row.ordered, row.shipped)).length,
  };
}

function groupBy<T>(rows: T[], keyOf: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const key = keyOf(row);
    const list = groups.get(key) ?? [];
    list.push(row);
    groups.set(key, list);
  }
  return groups;
}

function storeHistory(all: KeheStoreWeek[], periodRows: KeheStoreWeek[], storeId: string | null) {
  if (!storeId) return null;
  const known = all.filter((row) => row.accountId === storeId);
  const inPeriod = periodRows.filter((row) => row.accountId === storeId);
  const sample = inPeriod[0] ?? known[0];
  if (!sample) return null;
  return {
    accountId: storeId,
    name: sample.name,
    externalId: sample.externalId,
    weeks: weekPoints(inPeriod),
  };
}

/** Chain rollup is stores only. An order sitting on the parent company is not added again. */
function parentIds(rows: KeheStoreWeek[]) {
  return new Set(rows.map((row) => row.parentAccountId).filter((id): id is string => Boolean(id)));
}

function collapse(rows: KeheStoreWeek[]) {
  const map = new Map<string, KeheStoreWeek>();
  for (const row of rows) {
    const key = `${row.accountId}|${row.reportWeek}`;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...row, ordered: roundMoney(row.ordered), shipped: roundMoney(row.shipped) });
      continue;
    }
    prev.ordered = roundMoney(prev.ordered + row.ordered);
    prev.shipped = roundMoney(prev.shipped + row.shipped);
  }
  return [...map.values()];
}

function uniqueWeeks(rows: KeheStoreWeek[]) {
  return [...new Set(rows.map((row) => row.reportWeek))].sort();
}

function inSpan(week: string, from: string | null, to: string | null) {
  if (from && week < from) return false;
  if (to && week > to) return false;
  return true;
}

function isZeroFill(ordered: number, shipped: number) {
  return ordered > 0 && shipped <= 0.0001;
}

function daysBetween(earlier: string, later: string) {
  const [ay, am, ad] = earlier.split("-").map(Number);
  const [by, bm, bd] = later.split("-").map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}
