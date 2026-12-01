"use client";

import { useId, useMemo, useState } from "react";

import { channelTrendFillClass } from "@/lib/sales-channel-theme";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";

export type TrendChartMetric = "currency" | "count";

/**
 * Vertical time-series columns for ship-date buckets.
 * Time reads left → right; a light trend line and summary strip support quick YTD reads.
 */
export function RevenueTrendChart({
  points,
  metric = "currency",
  emptyMessage = "No data in this period to chart.",
}: {
  points: TrendPoint[];
  metric?: TrendChartMetric;
  emptyMessage?: string;
}) {
  const chartId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const summary = useMemo(() => summarize(points), [points]);
  const layout = useMemo(() => buildLayout(points, metric), [metric, points]);
  const format = metric === "count" ? formatCount : money;
  const accessibleTitle = useMemo(
    () => `Trends by period: ${points.map((point) => `${point.label} ${format(point.value)}`).join(", ")}`,
    [format, points],
  );

  if (points.length === 0) {
    return <p className="text-sm text-muted">{emptyMessage}</p>;
  }

  const highlight = activeIndex ?? summary.peakIndex;
  const focus = points[highlight];

  return (
    <div className="flex flex-col gap-4">
      <dl className="grid gap-3 sm:grid-cols-3">
        <Stat label="Period total" value={format(summary.total)} detail={`${points.length} buckets`} />
        <Stat
          label="Best period"
          value={format(summary.peakValue)}
          detail={points[summary.peakIndex]?.label ?? "—"}
        />
        <Stat
          label="Latest vs prior"
          value={summary.momLabel}
          detail={summary.momDetail}
          tone={summary.momTone}
        />
      </dl>

      <div
        className="relative rounded-xl border border-line/85 bg-paper px-2 pb-1 pt-4 sm:px-4"
        onMouseLeave={() => setActiveIndex(null)}
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-auto w-full max-h-[280px] min-h-[200px]"
          role="img"
          aria-labelledby={`${chartId}-title`}
        >
          <title id={`${chartId}-title`} suppressHydrationWarning>
            {accessibleTitle}
          </title>

          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={layout.plot.left}
                x2={layout.width - layout.plot.right}
                y1={tick.y}
                y2={tick.y}
                className="stroke-line"
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.65}
              />
              <text
                x={layout.plot.left - 8}
                y={tick.y + 4}
                textAnchor="end"
                className="fill-muted text-[10px] font-medium"
              >
                {tick.label}
              </text>
            </g>
          ))}

          <path
            d={layout.trendPath}
            fill="none"
            className="stroke-heading/25"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            pointerEvents="none"
          />

          {layout.bars.map((bar, index) => {
            const isActive = highlight === index;
            return (
              <g
                key={bar.key}
                className="cursor-pointer"
                onMouseEnter={() => setActiveIndex(index)}
                onFocus={() => setActiveIndex(index)}
                onBlur={() => setActiveIndex(null)}
                tabIndex={0}
                role="button"
                aria-label={`${points[index].label}, ${format(points[index].value)}`}
              >
                <rect
                  x={bar.x}
                  y={bar.y}
                  width={bar.width}
                  height={bar.height}
                  rx={bar.width / 2.8}
                  className={`transition-[fill,opacity] duration-150 ${
                    isActive ? "fill-lagoon" : "fill-lagoon/55"
                  }`}
                />
                <text
                  x={bar.centerX}
                  y={layout.height - 10}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${isActive ? "fill-heading" : "fill-muted"}`}
                >
                  {bar.xLabel}
                </text>
              </g>
            );
          })}
        </svg>

        <FocusCaption point={focus} index={highlight} total={points.length} mom={summary.momByIndex[highlight]} format={format} />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  detail,
  tone = "flat",
}: {
  label: string;
  value: string;
  detail: string;
  tone?: "up" | "down" | "flat";
}) {
  const toneClass = tone === "up" ? "text-[#2f6b4f]" : tone === "down" ? "text-hibiscus" : "text-heading";
  return (
    <div className="rounded-xl border border-line/80 bg-cream/35 px-3 py-2.5">
      <dt className="text-xs font-medium text-muted">{label}</dt>
      <dd className={`mt-1 font-display text-xl tabular-nums sm:text-2xl ${toneClass}`}>{value}</dd>
      <dd className="mt-0.5 text-xs text-muted">{detail}</dd>
    </div>
  );
}

function FocusCaption({
  point,
  index,
  total,
  mom,
  format,
}: {
  point: TrendPoint;
  index: number;
  total: number;
  mom: { label: string; tone: "up" | "down" | "flat" } | null;
  format: (value: number) => string;
}) {
  if (!point) return null;
  const momClass =
    mom?.tone === "up" ? "text-[#2f6b4f]" : mom?.tone === "down" ? "text-hibiscus" : "text-muted";
  return (
    <div className="border-t border-line px-2 py-3 sm:px-1">
      <p className="text-sm text-muted">
        <span className="font-semibold text-heading">{point.label}</span>
        <span className="mx-2 text-line">·</span>
        <span className="tabular-nums text-heading">{format(point.value)}</span>
        {mom ? (
          <>
            <span className="mx-2 text-line">·</span>
            <span className={`tabular-nums font-medium ${momClass}`}>{mom.label}</span>
          </>
        ) : null}
        <span className="ml-2 text-xs text-muted">
          {index + 1} of {total}
        </span>
      </p>
    </div>
  );
}

function summarize(points: TrendPoint[]) {
  const total = points.reduce((sum, point) => sum + point.value, 0);
  let peakIndex = 0;
  let peakValue = 0;
  points.forEach((point, index) => {
    if (point.value > peakValue) {
      peakValue = point.value;
      peakIndex = index;
    }
  });

  const momByIndex: ({ label: string; tone: "up" | "down" | "flat" } | null)[] = points.map((point, index) => {
    if (index === 0) return null;
    const prior = points[index - 1].value;
    if (prior <= 0) return { label: "No prior bucket", tone: "flat" as const };
    const change = Math.round(((point.value - prior) / prior) * 100);
    const sign = change > 0 ? "+" : "";
    return {
      label: `${sign}${change}% vs prior`,
      tone: change > 0 ? "up" : change < 0 ? "down" : "flat",
    };
  });

  const last = points.length - 1;
  const latestMom = last > 0 ? momByIndex[last] : null;
  return {
    total,
    peakIndex,
    peakValue,
    momByIndex,
    momLabel: latestMom?.label ?? (points.length === 1 ? "Single bucket" : "—"),
    momDetail: points.length > 1 ? points[last]?.label ?? "" : "Add another bucket to compare",
    momTone: latestMom?.tone ?? "flat",
  };
}

function buildLayout(points: TrendPoint[], metric: TrendChartMetric) {
  const width = 720;
  const height = 240;
  const plot = { left: 52, right: 12, top: 16, bottom: 36 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const maxValue = Math.max(...points.map((point) => point.value), 1);
  const yMax = niceCeil(maxValue, metric);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = yMax * fraction;
    const y = plot.top + innerH - (value / yMax) * innerH;
    return { value, y, label: metric === "count" ? compactCount(value) : compactMoney(value) };
  });

  const slot = innerW / points.length;
  const barWidth = Math.min(40, Math.max(12, slot * 0.55));
  const baseline = plot.top + innerH;

  const bars = points.map((point, index) => {
    const heightRatio = point.value / yMax;
    const barHeight = Math.max(heightRatio * innerH, point.value > 0 ? 4 : 0);
    const centerX = plot.left + slot * index + slot / 2;
    const x = centerX - barWidth / 2;
    const y = baseline - barHeight;
    return {
      key: point.label,
      x,
      y,
      width: barWidth,
      height: barHeight,
      centerX,
      xLabel: shortBucketLabel(point.label, points),
    };
  });

  const trendPoints = bars.filter((_, index) => points[index].value > 0);
  const trendPath =
    trendPoints.length > 1
      ? trendPoints
          .map((bar, index) => `${index === 0 ? "M" : "L"} ${bar.centerX} ${bar.y + 4}`)
          .join(" ")
      : "";

  return { width, height, plot, ticks, bars, trendPath, yMax };
}

function shortBucketLabel(label: string, all: TrendPoint[]) {
  const sameYear = all.every((point) => yearFromLabel(point.label) === yearFromLabel(all[0]?.label ?? ""));
  const month = label.replace(/\s+\d{4}$/, "").trim();
  if (sameYear && month.length <= 4) return month;
  if (label.length <= 6) return label;
  return month.slice(0, 3);
}

function yearFromLabel(label: string) {
  const match = label.match(/\d{4}$/);
  return match?.[0] ?? "";
}

function niceCeil(value: number, metric: TrendChartMetric) {
  if (value <= 0) return 1;
  if (metric === "count" && value <= 10) return Math.max(Math.ceil(value), 1);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Math.ceil(normalized / step) * step * magnitude;
}

function compactCount(value: number) {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `${Math.round(value / 1000)}k`;
  if (value >= 1000) return `${(value / 1000).toFixed(1)}k`;
  return Math.round(value).toLocaleString("en-US");
}

function formatCount(value: number) {
  return Math.round(value).toLocaleString("en-US");
}

function compactMoney(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 10_000) return `$${Math.round(value / 1000)}k`;
  if (value >= 1000) return `$${(value / 1000).toFixed(1)}k`;
  return money(value);
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

const SERIES_FILL = [
  "fill-lagoon",
  "fill-lagoon-deep",
  "fill-heading",
  "fill-hibiscus",
  "fill-muted",
  "fill-lagoon/45",
];

function seriesFillClass(series: TrendSeries, index: number) {
  return channelTrendFillClass(series.id) ?? channelTrendFillClass(series.label) ?? SERIES_FILL[index % SERIES_FILL.length];
}

export function MultiSeriesTrendChart({
  series,
  metric = "currency",
  emptyMessage = "No data in this period to chart.",
}: {
  series: TrendSeries[];
  metric?: TrendChartMetric;
  emptyMessage?: string;
}) {
  const chartId = useId();
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const visible = series.filter((item) => item.points.some((point) => point.value > 0));
  const layout = useMemo(() => buildStackedLayout(visible, metric), [metric, visible]);
  const format = metric === "count" ? formatCount : money;

  if (visible.length === 0 || layout.buckets.length === 0) {
    return <p className="text-sm text-muted">{emptyMessage}</p>;
  }

  const highlight = activeIndex ?? layout.buckets.length - 1;

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
        {visible.map((item, index) => (
          <li key={item.id} className="flex items-center gap-2">
            <span className={`inline-block h-2.5 w-2.5 rounded-full ${seriesFillClass(item, index)}`} />
            <span className="font-medium text-heading">{item.label}</span>
          </li>
        ))}
      </ul>
      <div
        className="relative rounded-xl border border-line/85 bg-paper px-2 pb-1 pt-4 sm:px-4"
        onMouseLeave={() => setActiveIndex(null)}
      >
        <svg
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-auto w-full max-h-[280px] min-h-[200px]"
          role="img"
          aria-labelledby={`${chartId}-title`}
        >
          <title id={`${chartId}-title`}>
            {layout.buckets.map((bucket, index) => `${bucket}: ${format(layout.totals[index] ?? 0)}`).join(", ")}
          </title>
          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={layout.plot.left}
                x2={layout.width - layout.plot.right}
                y1={tick.y}
                y2={tick.y}
                className="stroke-line"
                strokeWidth={1}
                strokeDasharray="4 4"
                opacity={0.65}
              />
              <text x={layout.plot.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-[10px] font-medium">
                {tick.label}
              </text>
            </g>
          ))}
          {layout.columns.map((column, index) => (
            <g
              key={column.key}
              className="cursor-pointer"
              onMouseEnter={() => setActiveIndex(index)}
              onFocus={() => setActiveIndex(index)}
              onBlur={() => setActiveIndex(null)}
              tabIndex={0}
              role="button"
              aria-label={`${layout.buckets[index]}, ${format(layout.totals[index] ?? 0)}`}
            >
              {column.segments.map((segment) => {
                const tone = visible[segment.seriesIndex];
                const fill = tone ? seriesFillClass(tone, segment.seriesIndex) : SERIES_FILL[0];
                return (
                  <rect
                    key={segment.key}
                    x={segment.x}
                    y={segment.y}
                    width={segment.width}
                    height={segment.height}
                    className={`${fill} ${highlight === index ? "opacity-100" : "opacity-80"}`}
                  />
                );
              })}
              <text
                x={column.centerX}
                y={layout.height - 10}
                textAnchor="middle"
                className={`text-[10px] font-medium ${highlight === index ? "fill-heading" : "fill-muted"}`}
              >
                {column.xLabel}
              </text>
            </g>
          ))}
        </svg>
        <div className="border-t border-line px-2 py-3 sm:px-1">
          <p className="text-sm text-heading">
            <span className="font-semibold">{layout.buckets[highlight]}</span>
            <span className="mx-2 text-line">·</span>
            <span className="tabular-nums">{format(layout.totals[highlight] ?? 0)}</span>
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            {visible.map((item, index) => (
              <li key={item.id} className="flex items-center gap-1.5">
                <span className={`inline-block h-2 w-2 shrink-0 rounded-full ${seriesFillClass(item, index)}`} aria-hidden />
                <span>
                  {item.label}{" "}
                  <span className="tabular-nums text-heading">{format(item.points[highlight]?.value ?? 0)}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function buildStackedLayout(series: TrendSeries[], metric: TrendChartMetric) {
  const width = 720;
  const height = 240;
  const plot = { left: 52, right: 12, top: 16, bottom: 36 };
  const labels = series[0]?.points.map((point) => point.label) ?? [];
  const totals = labels.map((_, index) => series.reduce((sum, item) => sum + (item.points[index]?.value ?? 0), 0));
  const maxValue = Math.max(...totals, 1);
  const yMax = niceCeil(maxValue, metric);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const ticks = [0, 0.5, 1].map((fraction) => {
    const value = yMax * fraction;
    const y = plot.top + innerH - (value / yMax) * innerH;
    return { value, y, label: metric === "count" ? compactCount(value) : compactMoney(value) };
  });
  const slot = labels.length > 0 ? innerW / labels.length : innerW;
  const barWidth = Math.min(36, Math.max(10, slot * 0.55));
  const baseline = plot.top + innerH;
  const columns = labels.map((label, index) => {
    const centerX = plot.left + slot * index + slot / 2;
    const x = centerX - barWidth / 2;
    let cursor = baseline;
    const segments = series
      .map((item, seriesIndex) => {
        const value = item.points[index]?.value ?? 0;
        const heightRatio = value / yMax;
        const barHeight = heightRatio * innerH;
        cursor -= barHeight;
        return { key: `${item.id}-${label}`, x, y: cursor, width: barWidth, height: barHeight, seriesIndex };
      })
      .filter((segment) => segment.height > 0);
    return {
      key: label,
      centerX,
      xLabel: shortBucketLabel(label, series[0]?.points ?? []),
      segments,
    };
  });
  return { width, height, plot, ticks, columns, buckets: labels, totals };
}