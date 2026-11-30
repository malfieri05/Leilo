import type { ChannelKey } from "@/lib/sources/sales-overview-model";

export type ChannelAccent = {
  symbol: string;
  chromeBorder: string;
  metaBox: string;
  tipBox: string;
  hero: string;
  bar: string;
  chip: string;
};

const accents: Record<ChannelKey, ChannelAccent> = {
  all: {
    symbol: "◇",
    chromeBorder: "border-l-[3px] border-l-sky",
    metaBox: "border-sky/25 bg-sky/8 text-ink",
    tipBox: "border-sky/20 bg-paper text-ink",
    hero: "sales-hero-all",
    bar: "bg-sky",
    chip: "bg-sky/15 text-heading",
  },
  direct: {
    symbol: "↑",
    chromeBorder: "border-l-[3px] border-l-[#2f6b4f]",
    metaBox: "border-[#2f6b4f]/25 bg-[#2f6b4f]/8 text-ink",
    tipBox: "border-[#2f6b4f]/20 bg-paper text-ink",
    hero: "sales-hero-direct",
    bar: "bg-[#2f6b4f]",
    chip: "bg-[#2f6b4f]/12 text-[#2f6b4f]",
  },
  kehe: {
    symbol: "◎",
    chromeBorder: "border-l-[3px] border-l-gold",
    metaBox: "border-gold/40 bg-gold/12 text-ink",
    tipBox: "border-gold/25 bg-paper text-ink",
    hero: "sales-hero-kehe",
    bar: "bg-gold",
    chip: "bg-gold/20 text-heading",
  },
  dsd: {
    symbol: "↗",
    chromeBorder: "border-l-[3px] border-l-hibiscus",
    metaBox: "border-hibiscus/30 bg-hibiscus/8 text-ink",
    tipBox: "border-hibiscus/20 bg-paper text-ink",
    hero: "sales-hero-dsd",
    bar: "bg-hibiscus",
    chip: "bg-hibiscus/12 text-hibiscus",
  },
  unfi: {
    symbol: "□",
    chromeBorder: "border-l-[3px] border-l-slate",
    metaBox: "border-slate/20 bg-slate/5 text-ink",
    tipBox: "border-line bg-paper text-ink",
    hero: "sales-hero-unfi",
    bar: "bg-slate",
    chip: "bg-slate/10 text-slate",
  },
};

export function channelAccent(channel: ChannelKey): ChannelAccent {
  return accents[channel];
}