import type { ChannelKey } from "@/lib/sources/sales-overview-model";

export type ChannelAccent = {
  symbol: string;
  chromeBorder: string;
  contentChrome: string;
  chromePanel: string;
  metaBox: string;
  tipBox: string;
  hero: string;
  bar: string;
  chip: string;
  toggleSelected: string;
  toggleThumbRing: string;
};

const accents: Record<ChannelKey, ChannelAccent> = {
  all: {
    symbol: "◇",
    chromeBorder: "border-l-[3px] border-l-purple",
    contentChrome: "sales-content-chrome-all",
    chromePanel: "sales-filter-chrome-all",
    metaBox: "border-purple/25 bg-purple/8 text-ink",
    tipBox: "border-purple/20 bg-paper text-ink",
    hero: "sales-hero-all",
    bar: "bg-purple",
    chip: "bg-purple/15 text-purple",
    toggleSelected: "text-purple",
    toggleThumbRing: "ring-purple",
  },
  direct: {
    symbol: "↑",
    chromeBorder: "border-l-[3px] border-l-sky",
    contentChrome: "sales-content-chrome-direct",
    chromePanel: "sales-filter-chrome-direct",
    metaBox: "border-sky/30 bg-sky/10 text-ink",
    tipBox: "border-sky/20 bg-paper text-ink",
    hero: "sales-hero-direct",
    bar: "bg-sky",
    chip: "bg-sky/15 text-sky",
    toggleSelected: "text-sky",
    toggleThumbRing: "ring-sky",
  },
  kehe: {
    symbol: "◎",
    chromeBorder: "border-l-[3px] border-l-[#9cc57a]",
    contentChrome: "sales-content-chrome-kehe",
    chromePanel: "sales-filter-chrome-kehe",
    metaBox: "border-[#9cc57a]/35 bg-[#9cc57a]/12 text-ink",
    tipBox: "border-[#9cc57a]/25 bg-paper text-ink",
    hero: "sales-hero-kehe",
    bar: "bg-[#9cc57a]",
    chip: "bg-[#9cc57a]/25 text-[color:var(--ink-kehe)]",
    toggleSelected: "text-[color:var(--ink-kehe)]",
    toggleThumbRing: "ring-[#9cc57a]",
  },
  dsd: {
    symbol: "↗",
    chromeBorder: "border-l-[3px] border-l-[#e89b5e]",
    contentChrome: "sales-content-chrome-dsd",
    chromePanel: "sales-filter-chrome-dsd",
    metaBox: "border-[#e89b5e]/30 bg-[#e89b5e]/10 text-ink",
    tipBox: "border-[#e89b5e]/20 bg-paper text-ink",
    hero: "sales-hero-dsd",
    bar: "bg-[#e89b5e]",
    chip: "bg-[#e89b5e]/15 text-[color:var(--ink-dsd)]",
    toggleSelected: "text-[color:var(--ink-dsd)]",
    toggleThumbRing: "ring-[#e89b5e]",
  },
  unfi: {
    symbol: "□",
    chromeBorder: "border-l-[3px] border-l-[#94a3b8]",
    contentChrome: "sales-content-chrome-unfi",
    chromePanel: "sales-filter-chrome-unfi",
    metaBox: "border-[#94a3b8]/35 bg-[#94a3b8]/12 text-ink",
    tipBox: "border-[#94a3b8]/25 bg-paper text-ink",
    hero: "sales-hero-unfi",
    bar: "bg-[#94a3b8]",
    chip: "bg-[#94a3b8]/25 text-[color:var(--ink-unfi)]",
    toggleSelected: "text-[color:var(--ink-unfi)]",
    toggleThumbRing: "ring-[#94a3b8]",
  },
};

export function channelAccent(channel: ChannelKey): ChannelAccent {
  return accents[channel];
}

export const salesOverviewMarkClass = "border border-purple/40 bg-purple/15 text-purple";
export const salesOverviewMarkClassOnDark = "bg-white/10 text-purple";

const trendLabelToChannel: Record<string, ChannelKey> = {
  direct: "direct",
  dsd: "dsd",
  kehe: "kehe",
  unfi: "unfi",
};

/** Tailwind `fill-*` for stacked revenue trend bars and legend swatches. */
const channelTrendFill: Record<ChannelKey, string> = {
  all: "fill-purple",
  direct: "fill-sky",
  kehe: "fill-[#9cc57a]",
  dsd: "fill-[#e89b5e]",
  unfi: "fill-[#94a3b8]",
};

export function channelTrendFillClass(idOrLabel: string): string | null {
  const key = trendLabelToChannel[idOrLabel.trim().toLowerCase()];
  return key ? channelTrendFill[key] : null;
}

export function channelToggleSelectedText(channel: ChannelKey): string {
  return accents[channel].toggleSelected;
}

export function channelContentChrome(channel: ChannelKey): string {
  return accents[channel].contentChrome;
}

/** Tailwind neutral border when no sales channel context is active. */
export const salesNeutralContentBorder = "border-line/90";