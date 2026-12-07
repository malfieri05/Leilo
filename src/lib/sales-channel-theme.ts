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
    chromeBorder: "border-l-[3px] border-l-[#f5c061]",
    contentChrome: "sales-content-chrome-kehe",
    chromePanel: "sales-filter-chrome-kehe",
    metaBox: "border-[#f5c061]/35 bg-[#f5c061]/12 text-ink",
    tipBox: "border-[#f5c061]/25 bg-paper text-ink",
    hero: "sales-hero-kehe",
    bar: "bg-[#f5c061]",
    chip: "bg-[#f5c061]/25 text-[#b8860b]",
    toggleSelected: "text-[#b8860b]",
    toggleThumbRing: "ring-[#b8860b]",
  },
  dsd: {
    symbol: "↗",
    chromeBorder: "border-l-[3px] border-l-mint",
    contentChrome: "sales-content-chrome-dsd",
    chromePanel: "sales-filter-chrome-dsd",
    metaBox: "border-mint/30 bg-mint/10 text-ink",
    tipBox: "border-mint/20 bg-paper text-ink",
    hero: "sales-hero-dsd",
    bar: "bg-mint",
    chip: "bg-mint/15 text-mint",
    toggleSelected: "text-mint",
    toggleThumbRing: "ring-mint",
  },
  unfi: {
    symbol: "□",
    chromeBorder: "border-l-[3px] border-l-[#c5ced6]",
    contentChrome: "sales-content-chrome-unfi",
    chromePanel: "sales-filter-chrome-unfi",
    metaBox: "border-[#c5ced6]/35 bg-[#c5ced6]/12 text-ink",
    tipBox: "border-[#c5ced6]/25 bg-paper text-ink",
    hero: "sales-hero-unfi",
    bar: "bg-[#c5ced6]",
    chip: "bg-[#c5ced6]/25 text-[#c5ced6]",
    toggleSelected: "text-[#c5ced6]",
    toggleThumbRing: "ring-[#c5ced6]",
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
  kehe: "fill-[#f5c061]",
  dsd: "fill-mint",
  unfi: "fill-[#c5ced6]",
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