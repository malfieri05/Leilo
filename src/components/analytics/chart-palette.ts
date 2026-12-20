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

/** Channel, status and can colors. Null when the series has no color of its own. */
function fixedSeriesColor(series: Pick<TrendSeries, "id" | "label">): string | null {
  return (
    channelColor(series.id) ??
    channelColor(series.label) ??
    STATUS_COLORS[series.id.trim().toLowerCase()] ??
    STATUS_COLORS[series.label.trim().toLowerCase()] ??
    flavorColor(series.label) ??
    flavorColor(series.id)
  );
}

export function seriesPaint(series: Pick<TrendSeries, "id" | "label">, index: number): SeriesPaint {
  const color = fixedSeriesColor(series) ?? SERIES_COLORS[index % SERIES_COLORS.length];
  return { color, fillClass: `fill-[${color}]` };
}

/**
 * Color by series id for a whole chart. Series without a color of their own take the next palette color
 * not already on the chart. Pass every series, hidden ones too, so colors hold still when one is toggled.
 */
export function seriesColors(series: Pick<TrendSeries, "id" | "label">[]): Map<string, string> {
  const fixed = series.map(fixedSeriesColor);
  const used = new Set(fixed.flatMap((color) => (color ? [color.toLowerCase()] : [])));
  return new Map(
    series.map((item, index) => {
      const own = fixed[index];
      if (own) return [item.id, own];
      const start = index % SERIES_COLORS.length;
      const ordered = [...SERIES_COLORS.slice(start), ...SERIES_COLORS.slice(0, start)];
      const color = ordered.find((candidate) => !used.has(candidate)) ?? ordered[0];
      used.add(color);
      return [item.id, color];
    }),
  );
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