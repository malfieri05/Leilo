"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";

import {
  ChartCrosshair,
  ChartEmpty,
  ChartFrame,
  ChartLegend,
  ChartTooltip,
  compactMetricAxis,
  formatMetricValue,
  seriesPaint,
  SINGLE_SERIES_COLOR,
  svgToClient,
  useChartFocus,
  type ChartLegendItem,
  type ChartMetric,
} from "@/components/analytics";
import { heroAxisPlan } from "@/components/analytics/hero-area-chart";
import type { TrendPoint, TrendSeries } from "@/lib/sources/trend-buckets";

export type TrendChartMetric = ChartMetric;
export type AxisCeiling = "standard" | "tight";

export function RevenueTrendChart({
  points,
  periodTotal,
  metric = "currency",
  emptyMessage = "No data in this period to chart.",
  accentColor = SINGLE_SERIES_COLOR,
  axisCeiling = "standard",
}: {
  points: TrendPoint[];
  /** When set, Period total shows this instead of summing bucket values (e.g. unique locations). */
  periodTotal?: number;
  metric?: TrendChartMetric;
  emptyMessage?: string;
  accentColor?: string;
  axisCeiling?: AxisCeiling;
}) {
  const chartId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = useChartFocus(points.length);
  const format = (value: number) => formatMetricValue(value, metric);

  const summary = useMemo(() => summarize(points, periodTotal), [periodTotal, points]);
  const layout = useMemo(() => buildLayout(points, metric, axisCeiling), [axisCeiling, metric, points]);
  const accessibleTitle = useMemo(
    () => `Trends by period: ${points.map((point) => `${point.label} ${format(point.value)}`).join(", ")}`,
    [format, points],
  );

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const bar = layout.bars[focus.activeIndex];
    if (!bar) {
      setAnchor(null);
      return;
    }
    setAnchor(svgToClient(svgRef.current, bar.centerX, bar.y));
  }, [focus.activeIndex, layout]);

  if (points.length === 0) {
    return <ChartEmpty message={emptyMessage} />;
  }

  const activeIndex = focus.activeIndex;
  const point = activeIndex != null ? points[activeIndex] : null;
  const bar = activeIndex != null ? layout.bars[activeIndex] : null;
  const mom = activeIndex != null ? summary.momByIndex[activeIndex] : null;
  const innerBottom = layout.plot.top + (layout.height - layout.plot.top - layout.plot.bottom);

  const priorValue = point?.priorYearValue ?? 0;
  const showPriorMarker = Boolean(point && priorValue > 0);

  return (
    <div className="flex flex-col gap-3">
      <dl className="flex flex-wrap gap-2">
        <Stat label="Period total" value={format(summary.total)} detail={`${points.length} buckets`} />
        <Stat
          label="Best period"
          value={format(summary.peakValue)}
          detail={points[summary.peakIndex]?.label ?? "—"}
        />
        <Stat
          label="Latest vs prior year"
          value={summary.momLabel.replace(/ vs prior year$/, "")}
          detail={summary.momDetail}
          tone={summary.momTone}
        />
      </dl>

      <ChartFrame
        ref={focus.containerRef}
        className="min-w-0"
        tabIndex={0}
        onMouseLeave={focus.onContainerLeave}
        onKeyDown={focus.onKeyDown}
      >
        <span id={chartId} className="sr-only">
          {accessibleTitle}
        </span>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-auto w-full min-h-[180px]"
          role="img"
          aria-labelledby={chartId}
        >
          <defs>
            <linearGradient id={`${chartId}-bar`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={accentColor} stopOpacity="1" />
              <stop offset="100%" stopColor={accentColor} stopOpacity="0.72" />
            </linearGradient>
          </defs>

          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={layout.plot.left}
                x2={layout.width - layout.plot.right}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                className="text-line"
                strokeWidth={1}
                opacity={tick.value === 0 ? 0.9 : 0.45}
              />
              <text x={layout.plot.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-[10px] font-medium">
                {tick.label}
              </text>
            </g>
          ))}

          {layout.priorPath ? (
            <path
              d={layout.priorPath}
              fill="none"
              stroke={accentColor}
              strokeWidth={1.75}
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.45}
              pointerEvents="none"
            />
          ) : null}

          {activeIndex != null ? (
            <ChartCrosshair
              x={bar?.centerX ?? null}
              top={layout.plot.top}
              bottom={innerBottom}
              markerY={bar?.y ?? null}
              secondaryMarkerY={showPriorMarker ? (bar?.priorY ?? null) : null}
              color={accentColor}
            />
          ) : null}

          <path
            d={layout.trendPath}
            fill="none"
            stroke={accentColor}
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.85}
            pointerEvents="none"
          />

          {layout.bars.map((barItem, index) => {
            const isActive = activeIndex === index;
            const idle = activeIndex == null;
            return (
              <g key={barItem.key} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
                <rect
                  x={barItem.hitX}
                  y={layout.plot.top}
                  width={barItem.hitWidth}
                  height={innerBottom - layout.plot.top}
                  fill="transparent"
                />
                <rect
                  x={barItem.x}
                  y={barItem.y}
                  width={barItem.width}
                  height={barItem.height}
                  rx={4}
                  fill={`url(#${chartId}-bar)`}
                  opacity={idle ? 0.92 : isActive ? 1 : 0.38}
                  className="transition-opacity duration-150 motion-reduce:transition-none"
                />
                <text
                  x={barItem.centerX}
                  y={layout.height - 10}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${isActive || idle ? "fill-heading" : "fill-muted"}`}
                >
                  {barItem.xLabel}
                </text>
              </g>
            );
          })}
        </svg>

        <ChartTooltip
          model={{
            open: activeIndex != null && Boolean(point),
            title: point?.tooltipLabel ?? point?.label ?? "",
            totalComparison: mom?.label ?? null,
            series: point
              ? [
                  {
                    id: "current",
                    label: "This period",
                    color: accentColor,
                    value: format(point.value),
                  },
                  {
                    id: "prior",
                    label: "Prior year",
                    color: accentColor,
                    swatchClass: "opacity-55 ring-1 ring-inset ring-heading/25",
                    value: priorValue > 0 ? format(priorValue) : "—",
                  },
                ]
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </ChartFrame>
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
  const toneClass = tone === "up" ? "text-up" : tone === "down" ? "text-hibiscus" : "text-heading";
  return (
    <div className="w-fit rounded-xl border border-line/80 bg-cream/35 px-3 py-2.5">
      <dt className="whitespace-nowrap text-xs font-medium text-muted">{label}</dt>
      <dd className={`mt-1 whitespace-nowrap font-display text-xl tabular-nums sm:text-2xl ${toneClass}`}>{value}</dd>
      <dd className="mt-0.5 whitespace-nowrap text-xs text-muted">{detail}</dd>
    </div>
  );
}

function summarize(points: TrendPoint[], periodTotal?: number) {
  const total = periodTotal ?? points.reduce((sum, point) => sum + point.value, 0);
  let peakIndex = 0;
  let peakValue = 0;
  points.forEach((point, index) => {
    if (point.value > peakValue) {
      peakValue = point.value;
      peakIndex = index;
    }
  });

  const momByIndex = points.map((point) => yearOverYearTone(point.value, point.priorYearValue));

  const last = points.length - 1;
  const latest = last >= 0 ? momByIndex[last] : null;
  return {
    total,
    peakIndex,
    peakValue,
    momByIndex,
    momLabel: latest?.label ?? "—",
    momDetail: points[last]?.label ?? "",
    momTone: latest?.tone ?? "flat",
  };
}

function yearOverYearTone(current: number, prior: number | undefined) {
  const baseline = prior ?? 0;
  const label = bucketChangeLabel(current, baseline) ?? "No prior year";
  if (baseline <= 0) return { label, tone: "flat" as const };
  const change = Math.round(((current - baseline) / baseline) * 100);
  return {
    label,
    tone: change > 0 ? ("up" as const) : change < 0 ? ("down" as const) : ("flat" as const),
  };
}

export function bucketChangeLabel(current: number, prior: number) {
  if (prior <= 0) return current > 0 ? "No prior year" : null;
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs prior year`;
}

function buildLayout(points: TrendPoint[], metric: TrendChartMetric, axisCeiling: AxisCeiling = "standard") {
  const width = 720;
  const height = 220;
  const plot = { left: 44, right: 8, top: 8, bottom: 26 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const maxValue = Math.max(...points.flatMap((point) => [point.value, point.priorYearValue ?? 0]), 1);
  const yMax = axisCeil(maxValue, metric, axisCeiling);

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = yMax * fraction;
    const y = plot.top + innerH - (value / yMax) * innerH;
    return { value, y, label: compactMetricAxis(value, metric) };
  });

  const slot = innerW / points.length;
  const barWidth = Math.min(42, Math.max(12, slot * 0.58));
  const baseline = plot.top + innerH;

  const bars = points.map((point, index) => {
    const heightRatio = point.value / yMax;
    const barHeight = Math.max(heightRatio * innerH, point.value > 0 ? 4 : 0);
    const centerX = plot.left + slot * index + slot / 2;
    const x = centerX - barWidth / 2;
    const y = baseline - barHeight;
    const priorY = baseline - ((point.priorYearValue ?? 0) / yMax) * innerH;
    return {
      key: point.label,
      x,
      y,
      priorY,
      width: barWidth,
      height: barHeight,
      centerX,
      hitX: plot.left + slot * index,
      hitWidth: slot,
      xLabel: bucketAxisLabel(points, index),
    };
  });

  const trendPoints = bars.filter((_, index) => points[index].value > 0);
  const trendPath =
    trendPoints.length > 1
      ? trendPoints.map((item, index) => `${index === 0 ? "M" : "L"} ${item.centerX} ${item.y}`).join(" ")
      : "";
  const priorPath = points.some((point) => (point.priorYearValue ?? 0) > 0)
    ? bars.map((item, index) => `${index === 0 ? "M" : "L"} ${item.centerX} ${item.priorY}`).join(" ")
    : "";

  return { width, height, plot, ticks, bars, trendPath, priorPath, yMax, baseline };
}

function bucketAxisLabel(points: TrendPoint[], index: number) {
  const labels = points.map((point) => shortBucketLabel(point.label, points));
  const daily = labels.length > 10 && labels.every((label) => /^[A-Za-z]{3} \d{1,2}$/.test(label));
  if (!daily) return labels[index] ?? "";
  return heroAxisPlan(labels).text[index] ?? "";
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

const TIGHT_STEPS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];

function tightCeil(value: number, metric: TrendChartMetric) {
  if (value <= 0) return 1;
  if (metric === "count" && value <= 10) return Math.max(Math.ceil(value), 1);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = TIGHT_STEPS.find((item) => normalized <= item) ?? 10;
  return step * magnitude;
}

function axisCeil(value: number, metric: TrendChartMetric, ceiling: AxisCeiling) {
  return ceiling === "tight" ? tightCeil(value, metric) : niceCeil(value, metric);
}

export function MultiSeriesTrendChart({
  series,
  metric = "currency",
  emptyMessage = "No data in this period to chart.",
  axisCeiling = "standard",
  hideZeroOnHover = false,
}: {
  series: TrendSeries[];
  metric?: TrendChartMetric;
  emptyMessage?: string;
  axisCeiling?: AxisCeiling;
  /** Drop series with no revenue in the hovered bucket. */
  hideZeroOnHover?: boolean;
}) {
  const chartId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const [legendHoverId, setLegendHoverId] = useState<string | null>(null);

  const withData = useMemo(
    () => series.filter((item) => item.points.some((point) => point.value > 0)),
    [series],
  );
  const visible = useMemo(
    () => withData.filter((item) => !hiddenIds.has(item.id)),
    [hiddenIds, withData],
  );

  const layout = useMemo(() => buildStackedLayout(visible, metric, axisCeiling), [axisCeiling, metric, visible]);
  const focus = useChartFocus(layout.buckets.length);
  const format = (value: number) => formatMetricValue(value, metric);

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const column = layout.columns[focus.activeIndex];
    if (!column) {
      setAnchor(null);
      return;
    }
    setAnchor(svgToClient(svgRef.current, column.centerX, column.topY));
  }, [focus.activeIndex, layout]);

  if (withData.length === 0 || layout.buckets.length === 0) {
    return <ChartEmpty message={emptyMessage} />;
  }

  if (visible.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        <ChartLegend
          items={legendItems(withData, hiddenIds, legendHoverId)}
          onToggle={toggleSeries(setHiddenIds)}
          onHover={setLegendHoverId}
        />
        <ChartEmpty message="Show at least one series to chart." />
      </div>
    );
  }

  const activeIndex = focus.activeIndex;
  const column = activeIndex != null ? layout.columns[activeIndex] : null;
  const total = activeIndex != null ? (layout.totals[activeIndex] ?? 0) : 0;
  const priorTotal =
    activeIndex == null
      ? 0
      : visible.reduce((sum, item) => sum + (item.points[activeIndex]?.priorYearValue ?? 0), 0);
  const innerBottom = layout.plot.top + (layout.height - layout.plot.top - layout.plot.bottom);

  const tooltipSeries =
    activeIndex == null
      ? []
      : visible.flatMap((item, index) => {
          const paint = seriesPaint(item, index);
          const value = item.points[activeIndex]?.value ?? 0;
          if (hideZeroOnHover && value <= 0) return [];
          const prior = item.points[activeIndex]?.priorYearValue ?? 0;
          return [{
            id: item.id,
            label: item.label,
            color: paint.color,
            value: format(value),
            comparison: bucketChangeLabel(value, prior),
          }];
        });

  return (
    <div className="flex flex-col gap-3">
      <ChartLegend
        items={legendItems(withData, hiddenIds, legendHoverId)}
        onToggle={toggleSeries(setHiddenIds)}
        onHover={setLegendHoverId}
      />
      <ChartFrame
        ref={focus.containerRef}
        tabIndex={0}
        onMouseLeave={focus.onContainerLeave}
        onKeyDown={focus.onKeyDown}
      >
        <span id={chartId} className="sr-only">
          {layout.buckets.map((bucket, index) => `${bucket}: ${format(layout.totals[index] ?? 0)}`).join(", ")}
        </span>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-auto w-full max-h-[240px] min-h-[160px]"
          role="img"
          aria-labelledby={chartId}
        >
          {layout.ticks.map((tick) => (
            <g key={tick.value}>
              <line
                x1={layout.plot.left}
                x2={layout.width - layout.plot.right}
                y1={tick.y}
                y2={tick.y}
                stroke="currentColor"
                className="text-line"
                strokeWidth={1}
                opacity={tick.value === 0 ? 0.9 : 0.45}
              />
              <text x={layout.plot.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-[10px] font-medium">
                {tick.label}
              </text>
            </g>
          ))}

          {activeIndex != null ? (
            <ChartCrosshair
              x={column?.centerX ?? null}
              top={layout.plot.top}
              bottom={innerBottom}
              markerY={column?.topY ?? null}
            />
          ) : null}

          {layout.columns.map((col, index) => {
            const isActive = activeIndex === index;
            const idle = activeIndex == null;
            return (
              <g key={col.key} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
                <rect
                  x={col.hitX}
                  y={layout.plot.top}
                  width={col.hitWidth}
                  height={innerBottom - layout.plot.top}
                  fill="transparent"
                />
                {col.segments.map((segment) => {
                  const item = visible[segment.seriesIndex];
                  if (!item) return null;
                  const paint = seriesPaint(item, segment.seriesIndex);
                  const emphasize = !legendHoverId || legendHoverId === item.id;
                  const opacity = idle ? (emphasize ? 0.95 : 0.28) : isActive ? (emphasize ? 1 : 0.28) : emphasize ? 0.42 : 0.22;
                  return (
                    <rect
                      key={segment.key}
                      x={segment.x}
                      y={segment.y}
                      width={segment.width}
                      height={segment.height}
                      rx={segment.isTop ? 3 : 0}
                      fill={paint.color}
                      opacity={opacity}
                      className="transition-opacity duration-150 motion-reduce:transition-none"
                    />
                  );
                })}
                <text
                  x={col.centerX}
                  y={layout.height - 10}
                  textAnchor="middle"
                  className={`text-[10px] font-medium ${isActive || idle ? "fill-heading" : "fill-muted"}`}
                >
                  {col.xLabel}
                </text>
              </g>
            );
          })}
        </svg>

        <ChartTooltip
          model={{
            open: activeIndex != null,
            title: activeIndex != null ? (layout.titles[activeIndex] ?? "") : "",
            total: activeIndex != null ? format(total) : undefined,
            totalComparison: activeIndex != null ? bucketChangeLabel(total, priorTotal) : null,
            series: tooltipSeries,
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
          density="compact"
        />
      </ChartFrame>
    </div>
  );
}

function legendItems(withData: TrendSeries[], hiddenIds: Set<string>, legendHoverId: string | null): ChartLegendItem[] {
  return withData.map((item, index) => {
    const paint = seriesPaint(item, index);
    return {
      id: item.id,
      label: item.label,
      color: paint.color,
      hidden: hiddenIds.has(item.id),
      muted: legendHoverId != null && legendHoverId !== item.id,
    };
  });
}

function toggleSeries(setHiddenIds: Dispatch<SetStateAction<Set<string>>>) {
  return (id: string) => {
    setHiddenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
}

function buildStackedLayout(series: TrendSeries[], metric: TrendChartMetric, axisCeiling: AxisCeiling = "standard") {
  const width = 720;
  const height = 200;
  const plot = { left: 52, right: 12, top: 10, bottom: 28 };
  const labels = series[0]?.points.map((point) => point.label) ?? [];
  const titles = series[0]?.points.map((point) => point.tooltipLabel ?? point.label) ?? [];
  const totals = labels.map((_, index) => series.reduce((sum, item) => sum + (item.points[index]?.value ?? 0), 0));
  const maxValue = Math.max(...totals, 1);
  const yMax = axisCeil(maxValue, metric, axisCeiling);
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const ticks = [0, 0.5, 1].map((fraction) => {
    const value = yMax * fraction;
    const y = plot.top + innerH - (value / yMax) * innerH;
    return { value, y, label: compactMetricAxis(value, metric) };
  });
  const slot = labels.length > 0 ? innerW / labels.length : innerW;
  const barWidth = Math.min(32, Math.max(10, slot * 0.48));
  const baseline = plot.top + innerH;
  const columns = labels.map((label, index) => {
    const centerX = plot.left + slot * index + slot / 2;
    const x = centerX - barWidth / 2;
    let cursor = baseline;
    const raw = series.map((item, seriesIndex) => {
      const value = item.points[index]?.value ?? 0;
      const barHeight = (value / yMax) * innerH;
      cursor -= barHeight;
      return { key: `${item.id}-${label}`, x, y: cursor, width: barWidth, height: barHeight, seriesIndex, value };
    });
    const segments = raw.filter((segment) => segment.height > 0);
    const topSegment = segments[segments.length - 1];
    return {
      key: label,
      centerX,
      topY: topSegment?.y ?? baseline,
      hitX: plot.left + slot * index,
      hitWidth: slot,
      xLabel: bucketAxisLabel(series[0]?.points ?? [], index),
      segments: segments.map((segment) => ({ ...segment, isTop: segment === topSegment })),
    };
  });
  return { width, height, plot, ticks, columns, buckets: labels, titles, totals };
}