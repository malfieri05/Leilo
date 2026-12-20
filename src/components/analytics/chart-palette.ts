import { flavorColor } from "@/lib/flavor-color";
import { channelTrendFillClass } from "@/lib/sales-channel-theme";
import type { TrendSeries } from "@/lib/sources/trend-buckets";

/** Brand channel colors: Direct sky, DSD orange, KEHE green, UNFI slate. Same values as the --channel-* tokens. */
export const CHANNEL_COLORS = {
  direct: "#57c3ee",
  dsd: "#e89b5e",
  kehe: "#9cc57a",
  unfi: "#94a3b8",
} as const;

/** Current-period line, prior-year dotted line and the soft area under the current line. */
export const CURRENT_PERIOD_LINE = "#2fa9e6";
export const PRIOR_YEAR_LINE = "#e89b5e";
export const CURRENT_PERIOD_FILL = "rgba(87, 195, 238, 0.14)";

/** Non-channel series (SKU, product type). Distinct hues, not slate. */
export const SERIES_COLORS = [
  "#57c3ee",
  "#e89b5e",
  "#9cc57a",
  "#b9a7d6",
  "#f3b5b0",
  "#f2d98a",
  "#94a3b8",
  "#2fa9e6",
] as const;

export const SINGLE_SERIES_COLOR = "#57c3ee";

/** Hero revenue chart on Sales Overview (all methods). */
export const SALES_OVERVIEW_CHART_COLOR = CURRENT_PERIOD_LINE;

const CHANNEL_BY_KEY: Record<string, keyof typeof CHANNEL_COLORS> = {
  direct: "direct",
  dsd: "dsd",
  kehe: "kehe",
  unfi: "unfi",
};

const STATUS_COLORS: Record<string, string> = {
  active: CHANNEL_COLORS.direct,
  "at-risk": "#e89b5e",
  "at risk": "#e89b5e",
  past: "#e68a8a",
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