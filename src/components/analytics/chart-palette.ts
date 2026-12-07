import { flavorColor } from "@/lib/flavor-color";
import { channelTrendFillClass } from "@/lib/sales-channel-theme";
import type { TrendSeries } from "@/lib/sources/trend-buckets";

/** Direct sky, DSD mint, KEHE gold, UNFI silver — same hues as sales chrome. */
export const CHANNEL_COLORS = {
  direct: "#57c3ee",
  dsd: "#8fbfa4",
  kehe: "#f5c061",
  unfi: "#c5ced6",
} as const;

/** Non-channel series (SKU, product type). Distinct hues, not slate. */
export const SERIES_COLORS = [
  "#0d9488",
  "#d97706",
  "#7c3aed",
  "#e11d48",
  "#2563eb",
  "#ea580c",
  "#db2777",
  "#4f46e5",
] as const;

export const SINGLE_SERIES_COLOR = "#57c3ee";

/** Hero revenue chart on Sales Overview (all methods). */
export const SALES_OVERVIEW_CHART_COLOR = "#a78bfa";

const CHANNEL_BY_KEY: Record<string, keyof typeof CHANNEL_COLORS> = {
  direct: "direct",
  dsd: "dsd",
  kehe: "kehe",
  unfi: "unfi",
};

const STATUS_COLORS: Record<string, string> = {
  active: CHANNEL_COLORS.direct,
  "at-risk": "#d97706",
  "at risk": "#d97706",
  past: "#e35c5c",
};

export type SeriesPaint = {
  color: string;
  fillClass: string;
};

export function channelColor(idOrLabel: string): string | null {
  const key = CHANNEL_BY_KEY[idOrLabel.trim().toLowerCase()];
  return key ? CHANNEL_COLORS[key] : null;
}

export function seriesPaint(series: Pick<TrendSeries, "id" | "label">, index: number): SeriesPaint {
  const status = STATUS_COLORS[series.id.trim().toLowerCase()] ?? STATUS_COLORS[series.label.trim().toLowerCase()];
  const color =
    channelColor(series.id) ??
    channelColor(series.label) ??
    status ??
    flavorColor(series.label) ??
    flavorColor(series.id) ??
    SERIES_COLORS[index % SERIES_COLORS.length];
  return { color, fillClass: `fill-[${color}]` };
}

/** @deprecated Use seriesPaint().color — kept for existing fill-class call sites. */
export function seriesFillClass(series: Pick<TrendSeries, "id" | "label">, index: number) {
  return seriesPaint(series, index).fillClass;
}

export function fillClassToSwatch(fillClass: string) {
  if (fillClass.startsWith("fill-")) return `bg-${fillClass.slice(5)}`;
  return fillClass;
}

export function legendSwatchClass(series: Pick<TrendSeries, "id" | "label">, index: number) {
  return fillClassToSwatch(seriesFillClass(series, index));
}

export { channelTrendFillClass };