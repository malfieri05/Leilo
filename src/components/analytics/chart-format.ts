/** Presentation formatting for analytics charts — mirrors prior `revenue-trend-chart` output. */

export type ChartMetric = "currency" | "count";

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatCount(value: number) {
  return Math.round(value).toLocaleString("en-US");
}

export function compactCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return Math.round(value).toLocaleString("en-US");
}

export function compactCurrency(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `$${Math.round(value / 1000)}k`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1)}k`;
  return formatCurrency(value);
}

export function formatMetricValue(value: number, metric: ChartMetric) {
  return metric === "count" ? formatCount(value) : formatCurrency(value);
}

export function compactMetricAxis(value: number, metric: ChartMetric) {
  return metric === "count" ? compactCount(value) : compactCurrency(value);
}