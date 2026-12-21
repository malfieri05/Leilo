import { accountRollupKey } from "@/lib/sources/account-hierarchy";
import { fillRate, industryBucket } from "@/lib/sources/kehe-model";
import { normalizeStateCode, stateDisplayName } from "@/lib/sources/landed-state";

/** One store's fill over the period, totaled in the database. */
export type KeheStoreTotals = {
  accountId: string;
  externalId: string;
  name: string;
  industryType: string | null;
  ownerName: string | null;
  state: string | null;
  parentAccountId: string | null;
  chainName: string | null;
  parentName: string | null;
  ordered: number;
  shipped: number;
  /** Weeks in the period with an order and nothing shipped. */
  zeroWeeks: number;
  /** Two of those weeks came one after the other. */
  zeroStreak: boolean;
};

export type KeheWeekTotals = { week: string; ordered: number; shipped: number };

export type KeheFillTotals = {
  /** Every report week, not only the period, oldest first. */
  weeks: KeheWeekTotals[];
  /** Stores with an order in the period. */
  stores: KeheStoreTotals[];
  /** The store picked on the page and its weeks in the period. */
  store: { accountId: string; name: string; externalId: string; weeks: KeheWeekTotals[] } | null;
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
/** Weekly reports can land a day apart, so 8 days still counts as the next week. */
export const STREAK_GAP_DAYS = 8;
/** Shipped dollars at or under this count as nothing shipped. */
export const ZERO_SHIPPED = 0.0001;

export function buildKeheFill(
  totals: KeheFillTotals,
  period: { from: string | null; to: string | null },
  today: string,
): KeheFillReport {
  const { weeks: all, stores } = totals;
  const latestWeek = all.at(-1)?.week ?? null;
  const last13 = all.slice(-13);
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const periodWeeks = all.filter((row) => inSpan(row.week, period.from, period.to));
  const headlines = {
    latest: headline("latest", all.slice(-1), latestWeek, latestWeek),
    weeks13: headline("weeks13", last13, last13[0]?.week ?? null, latestWeek),
    ytd: headline(
      "ytd",
      all.filter((row) => row.week >= yearStart),
      yearStart,
      latestWeek,
    ),
    allTime: headline("all", all, null, null),
  };
  const storeRows = stores.map(storeRow);
  const streaks = new Set(stores.filter((row) => row.zeroStreak).map((row) => row.accountId));
  const parents = parentIds(stores);
  return {
    latestWeek,
    period: sumFill(periodWeeks),
    headlines,
    weeks: periodWeeks.map(weekPoint),
    chains: breakdown(
      stores.filter((row) => !parents.has(row.accountId)),
      (row) => ({
        key: accountRollupKey({
          id: row.accountId,
          parentAccountId: row.parentAccountId,
          chainName: row.chainName,
        }),
        label: row.parentName?.trim() || row.chainName?.trim() || row.name,
      }),
    ),
    industries: breakdown(stores, (row) => {
      const label = industryBucket(row.industryType);
      return { key: label, label };
    }),
    owners: breakdown(stores, (row) => {
      const label = salesTerritory(row.ownerName);
      return { key: label, label };
    }),
    states: breakdown(stores, (row) => fillState(row.state), "fill"),
    lowest: storeRows
      .filter((row) => row.ordered >= 100 && row.fill != null)
      .sort((a, b) => (a.fill ?? 1) - (b.fill ?? 1) || b.ordered - a.ordered || a.name.localeCompare(b.name))
      .slice(0, LOWEST_CAP),
    streaks: storeRows
      .filter((row) => streaks.has(row.accountId))
      .sort((a, b) => b.zeroWeeks - a.zeroWeeks || a.name.localeCompare(b.name))
      .slice(0, STREAK_CAP),
    store: totals.store && { ...totals.store, weeks: totals.store.weeks.map(weekPoint) },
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

function headline(
  key: FillHeadline["key"],
  rows: KeheWeekTotals[],
  from: string | null,
  to: string | null,
): FillHeadline {
  return { key, ...sumFill(rows), from, to };
}

function weekPoint(row: KeheWeekTotals): FillWeekPoint {
  return { week: row.week, ...sumFill([row]) };
}

function breakdown(
  rows: KeheStoreTotals[],
  keyOf: (row: KeheStoreTotals) => { key: string; label: string },
  sort: "ordered" | "fill" = "ordered",
): FillBreakdownRow[] {
  const groups = new Map<string, { label: string; rows: KeheStoreTotals[] }>();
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
      zeroWeeks: group.rows.reduce((total, row) => total + row.zeroWeeks, 0),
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

function storeRow(row: KeheStoreTotals): FillStoreRow {
  return {
    accountId: row.accountId,
    externalId: row.externalId,
    name: row.name,
    ...sumFill([row]),
    zeroWeeks: row.zeroWeeks,
  };
}

/** Chain rollup is stores only. An order sitting on the parent company is not added again. */
function parentIds(rows: KeheStoreTotals[]) {
  return new Set(rows.map((row) => row.parentAccountId).filter((id): id is string => Boolean(id)));
}

function inSpan(week: string, from: string | null, to: string | null) {
  if (from && week < from) return false;
  if (to && week > to) return false;
  return true;
}

function roundMoney(value: number) {
  return Math.round(value * 100) / 100;
}
