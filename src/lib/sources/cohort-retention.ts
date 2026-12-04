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

export const REORDER_CHECKPOINTS = [30, 60, 120, 180, 240, 360] as const;
export type ReorderCheckpoint = (typeof REORDER_CHECKPOINTS)[number];

export const RETENTION_CHANNELS = ["Direct", "KEHE", "DSD"] as const;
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

/** Share of accounts with a second paid order by each day. An account is skipped until it is that old. */
export function reorderCheckpointRates(accounts: CheckpointInput[], today: string): CheckpointRate[] {
  return REORDER_CHECKPOINTS.map((days) => {
    let eligible = 0;
    let reordered = 0;
    for (const account of accounts) {
      if (daysBetween(account.firstOrder, today) < days) continue;
      eligible += 1;
      if (account.secondOrder && daysBetween(account.firstOrder, account.secondOrder) <= days) reordered += 1;
    }
    return { days, eligible, reordered, rate: eligible > 0 ? reordered / eligible : null };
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
  winBack: number;
  buyers: number;
};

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
    .map(([group, stats]) => ({ group, kind: "industry", ...stats }));
  const channelRows: RetentionBreakout[] = RETENTION_CHANNELS.map((group) => ({
    group,
    kind: "channel",
    winBack: channels.get(group)?.winBack ?? 0,
    buyers: channels.get(group)?.buyers ?? 0,
  }));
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
  return Number(today.slice(0, 4)) - 1;
}
