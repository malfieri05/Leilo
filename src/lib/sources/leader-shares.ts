import type { Sql } from "@/lib/db";
import { runRateInputsSql, runRateSql, runRateWindow, tooEarlySql } from "@/lib/run-rate";
import { accountRollupKeySql, accountRootJoinSql, accountRootsCte } from "@/lib/sources/account-hierarchy";
import { topAccountLeaders, topAccounts, trendRange, type ChannelScope, type TopAccountRow } from "@/lib/sources/channel-trends";
import { channelThroughPredicate } from "@/lib/sources/hubspot-channel-orders";
import { hubspotSalesToChannelSql } from "@/lib/sources/hubspot-sales-segment";
import { shipStateRegionSql, storeRegionSql } from "@/lib/sources/landed-state";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

/**
 * "% of total revenue" and "% of channel revenue" on the Top accounts (Leaders) lists.
 *
 * Each channel total is the revenue its own Leaders list draws from, with the same orders, region rule and window, before
 * the list keeps its top 40: Direct by the order's ship state, KEHE / DSD / UNFI through sales by the store's state.
 * KEHE's list uses the period itself (all time when the period has no dates); the others use the trend window (the last
 * 35 months when the period has no dates). The all-channel total is the four added together, so a row's share of it means
 * the same thing on every page. DSD is every partner, even when the page shows one.
 */

export type LeaderChannel = "direct" | "kehe" | "dsd" | "unfi";

export type LeaderTotals = Record<LeaderChannel, number> & { all: number };

export const LEADER_CHANNEL_LABELS: Record<LeaderChannel, string> = { direct: "Direct", kehe: "KEHE", dsd: "DSD", unfi: "UNFI" };

const num = (value: unknown) => {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** The order predicate and region rule each channel's Leaders list uses, on `orders o JOIN accounts a`. */
export function leaderChannelSql(channel: LeaderChannel, region: RegionKey, params: unknown[]) {
  if (channel === "direct") {
    return `(o.source = 'hubspot' AND COALESCE(o.revenue, 0) > 0 AND ${hubspotSalesToChannelSql()} = 'Direct' ${shipStateRegionSql(region, params)})`;
  }
  const method = channel === "kehe" ? "KEHE" : channel === "dsd" ? "DSD" : "UNFI";
  return `(${channelThroughPredicate(method)} ${storeRegionSql(region, params)})`;
}

/** Every channel's Leaders orders at once: the scope of the All Channels Top accounts list. */
export function allChannelsLeaderScope(organizationId: string, region: RegionKey): ChannelScope {
  const params: unknown[] = [organizationId];
  const parts = (["direct", "kehe", "dsd", "unfi"] as const).map((channel) => leaderChannelSql(channel, region, params));
  return { params, whereSql: `(${parts.join(" OR ")})` };
}

function windowSql(from: string | null, to: string | null, params: unknown[]) {
  if (!from || !to) return "TRUE";
  params.push(from, to);
  return `o.ship_date >= $${params.length - 1}::date AND o.ship_date <= $${params.length}::date`;
}

/**
 * The four channel totals and their sum, for one region and period. One query. All four use one window, the one the
 * page's Leaders list uses: "trend" (trendRange: the period, or the last 35 months for All time) on All Channels,
 * Direct, DSD and UNFI; "period" (the period itself, all dates for All time) on KEHE. For a dated period the two match.
 */
export async function leaderTotals(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  window: "trend" | "period" = "trend",
): Promise<LeaderTotals> {
  const params: unknown[] = [organizationId];
  const range = window === "trend" ? trendRange(period, today) : period;
  const dates = windowSql(range.from, range.to, params);
  const column = (channel: LeaderChannel) => {
    const where = leaderChannelSql(channel, region, params);
    return `COALESCE(SUM(o.revenue) FILTER (WHERE ${where} AND ${dates}), 0) AS ${channel}`;
  };
  const columns = (["direct", "kehe", "dsd", "unfi"] as const).map(column).join(",\n         ");
  const rows = (await sql.query(
    `SELECT
         ${columns}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       WHERE o.organization_id = $1
         AND o.source = 'hubspot'
         AND o.ship_date IS NOT NULL`,
    params,
  )) as Record<string, unknown>[];
  const row = rows[0] ?? {};
  const totals = { direct: num(row.direct), kehe: num(row.kehe), dsd: num(row.dsd), unfi: num(row.unfi) };
  return { ...totals, all: totals.direct + totals.kehe + totals.dsd + totals.unfi };
}

/** Share of a total as a fraction, or null when the total is not above $0. */
export function share(part: number, total: number) {
  return total > 0 ? part / total : null;
}

/** A channel page's rows with both shares. */
export function withShares(rows: TopAccountRow[], channel: LeaderChannel, totals: LeaderTotals): TopAccountRow[] {
  return rows.map((row) => ({
    ...row,
    shareOfTotal: share(row.revenue, totals.all),
    shareOfChannel: share(row.revenue, totals[channel]),
  }));
}

/** Revenue in each channel for one row of the All Channels list. */
export type ChannelSplit = Record<LeaderChannel, number>;

/** The channel with the most revenue. Ties go to the earlier channel in Direct, KEHE, DSD, UNFI. */
export function mainChannel(split: ChannelSplit): LeaderChannel | null {
  let best: LeaderChannel | null = null;
  for (const channel of ["direct", "kehe", "dsd", "unfi"] as const) {
    if (split[channel] > 0 && (best == null || split[channel] > split[best])) best = channel;
  }
  return best;
}

/**
 * All Channels rows: share of the all-channel total, and share of the main channel's total using the row's revenue in that
 * channel only.
 */
export function withMainChannelShares(
  rows: TopAccountRow[],
  splits: Map<string, ChannelSplit>,
  totals: LeaderTotals,
): TopAccountRow[] {
  return rows.map((row) => {
    const split = row.key ? splits.get(row.key) : undefined;
    const main = split ? mainChannel(split) : null;
    return {
      ...row,
      shareOfTotal: share(row.revenue, totals.all),
      shareOfChannel: main && split ? share(split[main], totals[main]) : null,
      mainChannel: main ? LEADER_CHANNEL_LABELS[main] : null,
    };
  });
}

/**
 * Each All Channels row's revenue per channel, in the trend window the list itself uses. `grain` "location" keys by
 * company id; "account" by the same roll-up key as topAccountLeaders.
 */
export async function channelSplits(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
  grain: "location" | "account",
  keys: string[],
): Promise<Map<string, ChannelSplit>> {
  const splits = new Map<string, ChannelSplit>();
  if (!keys.length) return splits;
  const params: unknown[] = [organizationId];
  const trend = trendRange(period, today);
  const window = windowSql(trend.from, trend.to, params);
  const columns = (["direct", "kehe", "dsd", "unfi"] as const)
    .map((channel) => `COALESCE(SUM(o.revenue) FILTER (WHERE ${leaderChannelSql(channel, region, params)}), 0) AS ${channel}`)
    .join(",\n         ");
  params.push(keys);
  const keySlot = `$${params.length}`;
  const key = grain === "location" ? "a.id::text" : `(${accountRollupKeySql("a")})::text`;
  const rows = (await sql.query(
    `${grain === "account" ? `WITH ${accountRootsCte()}` : ""}
     SELECT ${key} AS key,
         ${columns}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${grain === "account" ? accountRootJoinSql("a") : ""}
       WHERE o.organization_id = $1
         AND o.source = 'hubspot'
         AND ${window}
         AND ${key} = ANY(${keySlot}::text[])
       GROUP BY 1`,
    params,
  )) as Record<string, unknown>[];
  for (const row of rows) {
    splits.set(String(row.key), { direct: num(row.direct), kehe: num(row.kehe), dsd: num(row.dsd), unfi: num(row.unfi) });
  }
  return splits;
}

/** The All Channels Top accounts list: every channel's Leaders orders, with both shares and each row's main channel. */
export async function allChannelLeaders(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  period: ResolvedPeriod,
  today: string,
): Promise<{ locations: TopAccountRow[]; accounts: TopAccountRow[] }> {
  const scope = allChannelsLeaderScope(organizationId, region);
  const [locations, accounts, totals] = await Promise.all([
    topAccounts(sql, scope, period, today),
    topAccountLeaders(sql, scope, period, today),
    leaderTotals(sql, organizationId, region, period, today),
  ]);
  const keys = (rows: TopAccountRow[]) => rows.map((row) => row.key).filter((key): key is string => Boolean(key));
  const [locationSplits, accountSplits] = await Promise.all([
    channelSplits(sql, organizationId, region, period, today, "location", keys(locations)),
    channelSplits(sql, organizationId, region, period, today, "account", keys(accounts)),
  ]);
  return {
    locations: withMainChannelShares(locations, locationSplits, totals),
    accounts: await withLeaderRunRates(sql, organizationId, region, "all", period, today, withMainChannelShares(accounts, accountSplits, totals)),
  };
}

/** An account row's average monthly revenue in one channel (or every channel), from its locations. */
export type LeaderRunRate = { monthly: number | null; tooEarly: boolean; counted: number; tooEarlyCount: number };

/**
 * "Avg revenue / location" on the Accounts side of Top accounts: the average of the account's locations' run rates
 * (src/lib/run-rate.ts), using only that channel's orders and each location's first order in that channel. Locations
 * under 60 days are left out and counted apart; with none old enough, the row shows their average marked too early.
 * The as-of day is the end of the period, or today. `channel` "all" uses every channel's Leaders orders.
 */
export async function leaderRunRates(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  channel: LeaderChannel | "all",
  asOf: string,
  keys: string[],
): Promise<Map<string, LeaderRunRate>> {
  const rates = new Map<string, LeaderRunRate>();
  if (!keys.length) return rates;
  const params: unknown[] = [organizationId];
  const orders =
    channel === "all"
      ? `(${(["direct", "kehe", "dsd", "unfi"] as const).map((one) => leaderChannelSql(one, region, params)).join(" OR ")})`
      : leaderChannelSql(channel, region, params);
  const window = runRateWindow(asOf);
  params.push(asOf, window.from, window.to, keys);
  const n = params.length;
  const slots = { asOf: `$${n - 3}`, from: `$${n - 2}`, to: `$${n - 1}` };
  const key = `(${accountRollupKeySql("a")})::text`;
  const rows = (await sql.query(
    `WITH ${accountRootsCte()},
     loc AS (
       SELECT ${key} AS key, a.id AS loc_id, ${runRateInputsSql("o", slots)}
       FROM orders o
       JOIN accounts a ON a.id = o.account_id
       ${accountRootJoinSql("a")}
       WHERE o.organization_id = $1
         AND o.ship_date IS NOT NULL
         AND o.ship_date <= ${slots.asOf}::date
         AND ${orders}
         AND ${key} = ANY($${n}::text[])
       GROUP BY 1, 2
     ),
     rate AS (
       SELECT key, ${runRateSql({ first: "rr_first", window: "rr_window", toDate: "rr_to_date" }, slots)} AS monthly,
              ${tooEarlySql("rr_first", slots.asOf)} AS early
       FROM loc
     )
     SELECT key,
            AVG(monthly) FILTER (WHERE NOT early AND monthly > 0) AS counted_avg,
            AVG(monthly) FILTER (WHERE early) AS early_avg,
            (COUNT(*) FILTER (WHERE NOT early AND monthly > 0))::int AS counted,
            (COUNT(*) FILTER (WHERE early))::int AS early_count
     FROM rate
     GROUP BY key`,
    params,
  )) as Record<string, unknown>[];
  for (const row of rows) {
    const counted = num(row.counted);
    const early = row.early_avg == null ? null : num(row.early_avg);
    rates.set(String(row.key), {
      monthly: counted > 0 ? num(row.counted_avg) : early,
      tooEarly: counted === 0 && early != null,
      counted,
      tooEarlyCount: num(row.early_count),
    });
  }
  return rates;
}

/** Account rows with their run rate (`leaderRunRates`) as of the period's end, or today. */
export async function withLeaderRunRates(
  sql: Sql,
  organizationId: string,
  region: RegionKey,
  channel: LeaderChannel | "all",
  period: Pick<ResolvedPeriod, "to">,
  today: string,
  rows: TopAccountRow[],
): Promise<TopAccountRow[]> {
  const asOf = period.to && period.to < today ? period.to : today;
  const keys = rows.map((row) => row.key).filter((key): key is string => Boolean(key));
  const rates = await leaderRunRates(sql, organizationId, region, channel, asOf, keys);
  return rows.map((row) => ({ ...row, runRate: (row.key && rates.get(row.key)) || null }));
}
