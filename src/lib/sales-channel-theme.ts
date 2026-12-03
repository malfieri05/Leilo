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
    chromeBorder: "border-l-[3px] border-l-sky",
    contentChrome: "sales-content-chrome-all",
    chromePanel: "sales-filter-chrome-all",
    metaBox: "border-sky/25 bg-sky/8 text-ink",
    tipBox: "border-sky/20 bg-paper text-ink",
    hero: "sales-hero-all",
    bar: "bg-sky",
    chip: "bg-sky/15 text-sky",
    toggleSelected: "text-sky",
    toggleThumbRing: "ring-sky",
  },
  direct: {
    symbol: "↑",
    chromeBorder: "border-l-[3px] border-l-[#2f6b4f]",
    contentChrome: "sales-content-chrome-direct",
    chromePanel: "sales-filter-chrome-direct",
    metaBox: "border-[#2f6b4f]/25 bg-[#2f6b4f]/8 text-ink",
    tipBox: "border-[#2f6b4f]/20 bg-paper text-ink",
    hero: "sales-hero-direct",
    bar: "bg-[#2f6b4f]",
    chip: "bg-[#2f6b4f]/12 text-[#2f6b4f]",
    toggleSelected: "text-[#2f6b4f]",
    toggleThumbRing: "ring-[#2f6b4f]",
  },
  kehe: {
    symbol: "◎",
    chromeBorder: "border-l-[3px] border-l-[#7c5cba]",
    contentChrome: "sales-content-chrome-kehe",
    chromePanel: "sales-filter-chrome-kehe",
    metaBox: "border-[#7c5cba]/30 bg-[#7c5cba]/10 text-ink",
    tipBox: "border-[#7c5cba]/25 bg-paper text-ink",
    hero: "sales-hero-kehe",
    bar: "bg-[#7c5cba]",
    chip: "bg-[#7c5cba]/15 text-[#7c5cba]",
    toggleSelected: "text-[#7c5cba]",
    toggleThumbRing: "ring-[#7c5cba]",
  },
  dsd: {
    symbol: "↗",
    chromeBorder: "border-l-[3px] border-l-sky",
    contentChrome: "sales-content-chrome-dsd",
    chromePanel: "sales-filter-chrome-dsd",
    metaBox: "border-sky/30 bg-sky/10 text-ink",
    tipBox: "border-sky/20 bg-paper text-ink",
    hero: "sales-hero-dsd",
    bar: "bg-sky",
    chip: "bg-sky/15 text-sky",
    toggleSelected: "text-sky",
    toggleThumbRing: "ring-sky",
  },
  unfi: {
    symbol: "□",
    chromeBorder: "border-l-[3px] border-l-[#f5c061]",
    contentChrome: "sales-content-chrome-unfi",
    chromePanel: "sales-filter-chrome-unfi",
    metaBox: "border-[#f5c061]/35 bg-[#f5c061]/12 text-ink",
    tipBox: "border-[#f5c061]/25 bg-paper text-ink",
    hero: "sales-hero-unfi",
    bar: "bg-[#f5c061]",
    chip: "bg-[#f5c061]/25 text-[#b8860b]",
    toggleSelected: "text-[#b8860b]",
    toggleThumbRing: "ring-[#b8860b]",
  },
};

export function channelAccent(channel: ChannelKey): ChannelAccent {
  return accents[channel];
}

const trendLabelToChannel: Record<string, ChannelKey> = {
  direct: "direct",
  dsd: "dsd",
  kehe: "kehe",
  unfi: "unfi",
};

/** Tailwind `fill-*` for stacked revenue trend bars and legend swatches. */
const channelTrendFill: Record<ChannelKey, string> = {
  all: "fill-sky",
  direct: "fill-[#2f6b4f]",
  kehe: "fill-[#7c5cba]",
  dsd: "fill-sky",
  unfi: "fill-[#f5c061]",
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