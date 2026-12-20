/** Calendar-month shift. Day clamps to the last day of the target month. */
export function shiftMonths(iso: string, months: number) {
  const [year, month, day] = iso.split("-").map(Number);
  const cursor = new Date(Date.UTC(year, month - 1 + months, 1));
  const lastDay = new Date(Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 0)).getUTCDate();
  const resolvedDay = Math.min(day, lastDay);
  const y = cursor.getUTCFullYear();
  const m = String(cursor.getUTCMonth() + 1).padStart(2, "0");
  const d = String(resolvedDay).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export const REORDER_CHECKPOINTS = [30, 60, 90, 180, 240, 360] as const;
export type ReorderCheckpoint = (typeof REORDER_CHECKPOINTS)[number];

export const RETENTION_CHANNELS = ["Direct", "KEHE", "DSD", "UNFI"] as const;
export type RetentionChannel = (typeof RETENTION_CHANNELS)[number];

export const NEEDS_TYPE = "Needs a type";

export function daysBetween(fromIso: string, toIso: string) {
  const [fromYear, fromMonth, fromDay] = fromIso.split("-").map(Number);
  const [toYear, toMonth, toDay] = toIso.split("-").map(Number);
  const from = Date.UTC(fromYear, fromMonth - 1, fromDay);
  const to = Date.UTC(toYear, toMonth - 1, toDay);
  return Math.round((to - from) / 86_400_000);
}

/** 1–2 lifetime paid orders, one in the past 365 days, and the latest more than 90 days ago. */
export function isWinBack(lifetimeOrders: number, lastOrder: string, today: string) {
  if (lifetimeOrders < 1 || lifetimeOrders > 2) return false;
  const age = daysBetween(lastOrder, today);
  return age > 90 && age <= 365;
}

export function retentionChannel(value: string): RetentionChannel | null {
  return (RETENTION_CHANNELS as readonly string[]).includes(value) ? (value as RetentionChannel) : null;
}

export type CheckpointInput = {
  firstOrder: string;
  secondOrder: string | null;
};

export type CheckpointRate = {
  days: ReorderCheckpoint;
  eligible: number;
  reordered: number;
  rate: number | null;
};

/** One cohort per row: accounts old enough for the furthest checkpoint anyone has reached. Earlier days use that set, so the rate cannot fall. */
export function reorderCheckpointRates(accounts: CheckpointInput[], today: string): CheckpointRate[] {
  const aged = accounts.map((account) => ({
    age: daysBetween(account.firstOrder, today),
    reorderDays: account.secondOrder ? daysBetween(account.firstOrder, account.secondOrder) : null,
  }));
  let horizon: ReorderCheckpoint | null = null;
  for (const days of REORDER_CHECKPOINTS) {
    if (aged.some((row) => row.age >= days)) horizon = days;
  }
  if (horizon == null) {
    return REORDER_CHECKPOINTS.map((days) => ({ days, eligible: 0, reordered: 0, rate: null }));
  }
  const matureDays = horizon;
  const cohort = aged.filter((row) => row.age >= matureDays);
  return REORDER_CHECKPOINTS.map((days) => {
    if (days > matureDays) return { days, eligible: 0, reordered: 0, rate: null };
    const reordered = cohort.filter((row) => row.reorderDays != null && row.reorderDays <= days).length;
    return { days, eligible: cohort.length, reordered, rate: reordered / cohort.length };
  });
}

export type WinBackAccount = {
  industry: string;
  channel: RetentionChannel;
  lifetimeOrders: number;
  lastOrder: string;
};

export type RetentionBreakout = {
  group: string;
  kind: "industry" | "channel";
  /** @deprecated Win-back; prefer revenue / locations */
  winBack?: number;
  buyers?: number;
  revenue: number;
  share: number;
  locations: number;
};

export type AccountDetailAccount = {
  industry: string;
  channel: RetentionChannel;
  revenue: number;
  /** Store doors under this row (1 for a single location; >1 when rolled to a parent). */
  locations?: number;
};

/** Aggregate period revenue and distinct locations by industry and channel. */
export function accountDetailsBreakout(accounts: AccountDetailAccount[]) {
  const totalRevenue = accounts.reduce((sum, account) => sum + account.revenue, 0);
  const industries = new Map<string, { revenue: number; locations: number }>();
  const channels = new Map<RetentionChannel, { revenue: number; locations: number }>(
    RETENTION_CHANNELS.map((channel) => [channel, { revenue: 0, locations: 0 }]),
  );
  for (const account of accounts) {
    const doors = Math.max(1, account.locations ?? 1);
    const industry = industries.get(account.industry) ?? { revenue: 0, locations: 0 };
    industry.revenue += account.revenue;
    industry.locations += doors;
    industries.set(account.industry, industry);
    const channel = channels.get(account.channel);
    if (!channel) continue;
    channel.revenue += account.revenue;
    channel.locations += doors;
  }
  const industryRows: RetentionBreakout[] = [...industries.entries()]
    .sort((left, right) => right[1].revenue - left[1].revenue || left[0].localeCompare(right[0]))
    .map(([group, stats]) => ({
      group,
      kind: "industry" as const,
      revenue: stats.revenue,
      locations: stats.locations,
      share: totalRevenue > 0 ? stats.revenue / totalRevenue : 0,
    }));
  const channelRows: RetentionBreakout[] = RETENTION_CHANNELS.map((group) => {
    const stats = channels.get(group) ?? { revenue: 0, locations: 0 };
    return {
      group,
      kind: "channel" as const,
      revenue: stats.revenue,
      locations: stats.locations,
      share: totalRevenue > 0 ? stats.revenue / totalRevenue : 0,
    };
  });
  const locations = accounts.reduce((sum, account) => sum + Math.max(1, account.locations ?? 1), 0);
  return { totalRevenue, locations, rows: [...industryRows, ...channelRows] };
}

export function winBackBreakout(accounts: WinBackAccount[], today: string) {
  const buyers = accounts.filter((account) => {
    const age = daysBetween(account.lastOrder, today);
    return age >= 0 && age <= 365;
  });
  const flagged = buyers.filter((account) => isWinBack(account.lifetimeOrders, account.lastOrder, today));
  const industries = new Map<string, { winBack: number; buyers: number }>();
  const channels = new Map<RetentionChannel, { winBack: number; buyers: number }>(
    RETENTION_CHANNELS.map((channel) => [channel, { winBack: 0, buyers: 0 }]),
  );
  for (const account of buyers) {
    const industry = industries.get(account.industry) ?? { winBack: 0, buyers: 0 };
    industry.buyers += 1;
    if (isWinBack(account.lifetimeOrders, account.lastOrder, today)) industry.winBack += 1;
    industries.set(account.industry, industry);
    const channel = channels.get(account.channel);
    if (!channel) continue;
    channel.buyers += 1;
    if (isWinBack(account.lifetimeOrders, account.lastOrder, today)) channel.winBack += 1;
  }
  const industryRows: RetentionBreakout[] = [...industries.entries()]
    .sort((left, right) => right[1].buyers - left[1].buyers || left[0].localeCompare(right[0]))
    .map(([group, stats]) => ({
      group,
      kind: "industry" as const,
      winBack: stats.winBack,
      buyers: stats.buyers,
      revenue: 0,
      share: 0,
      locations: stats.buyers,
    }));
  const channelRows: RetentionBreakout[] = RETENTION_CHANNELS.map((group) => {
    const stats = channels.get(group) ?? { winBack: 0, buyers: 0 };
    return {
      group,
      kind: "channel" as const,
      winBack: stats.winBack,
      buyers: stats.buyers,
      revenue: 0,
      share: 0,
      locations: stats.buyers,
    };
  });
  return { winBack: flagged.length, buyers: buyers.length, rows: [...industryRows, ...channelRows] };
}

export type ReorderAccount = CheckpointInput & {
  industry: string;
  channel: RetentionChannel;
};

export type ReorderRow = {
  group: string;
  kind: "industry" | "channel";
  accounts: number;
  rates: CheckpointRate[];
};

export function reorderCurveRows(accounts: ReorderAccount[], today: string): ReorderRow[] {
  const byIndustry = new Map<string, ReorderAccount[]>();
  const byChannel = new Map<RetentionChannel, ReorderAccount[]>(RETENTION_CHANNELS.map((channel) => [channel, []]));
  for (const account of accounts) {
    const list = byIndustry.get(account.industry) ?? [];
    list.push(account);
    byIndustry.set(account.industry, list);
    byChannel.get(account.channel)?.push(account);
  }
  const industryRows: ReorderRow[] = [...byIndustry.entries()]
    .sort((left, right) => right[1].length - left[1].length || left[0].localeCompare(right[0]))
    .map(([group, list]) => ({
      group,
      kind: "industry",
      accounts: list.length,
      rates: reorderCheckpointRates(list, today),
    }));
  const channelRows: ReorderRow[] = RETENTION_CHANNELS.map((group) => {
    const list = byChannel.get(group) ?? [];
    return { group, kind: "channel", accounts: list.length, rates: reorderCheckpointRates(list, today) };
  });
  return [...industryRows, ...channelRows];
}

export function retentionYearOptions(today: string) {
  const year = Number(today.slice(0, 4));
  return [year - 2, year - 1, year];
}

export function defaultRetentionYear(today: string) {
  return Number(today.slice(0, 4));
}
