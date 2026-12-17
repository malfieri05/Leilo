"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { ChartCrosshair } from "@/components/analytics/chart-crosshair";
import { ChartEmpty } from "@/components/analytics/chart-empty";
import { compactMetricAxis, formatMetricValue, type ChartMetric } from "@/components/analytics/chart-format";
import { svgToClient } from "@/components/analytics/chart-svg";
import { ChartTooltip } from "@/components/analytics/chart-tooltip";
import { useChartFocus } from "@/components/analytics/use-chart-focus";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function HeroAreaChart({
  points,
  color,
  metric = "currency",
  emptyMessage = "No data in this period to chart.",
  className = "",
  compact = false,
}: {
  points: TrendPoint[];
  color: string;
  metric?: ChartMetric;
  emptyMessage?: string;
  className?: string;
  compact?: boolean;
}) {
  const chartId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = useChartFocus(points.length);
  const format = (value: number) => formatMetricValue(value, metric);
  const layout = useMemo(() => buildHeroLayout(points, metric, compact), [compact, metric, points]);
  const hasPriorYear = points.some((point) => (point.priorYearValue ?? 0) > 0);

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const node = layout.nodes[focus.activeIndex];
    if (!node) {
      setAnchor(null);
      return;
    }
    setAnchor(svgToClient(svgRef.current, node.x, node.y));
  }, [focus.activeIndex, layout]);

  if (points.length === 0) {
    return <ChartEmpty message={emptyMessage} />;
  }

  const activeIndex = focus.activeIndex;
  const node = activeIndex != null ? layout.nodes[activeIndex] : null;
  const point = activeIndex != null ? points[activeIndex] : null;
  const priorValue = point?.priorYearValue ?? 0;
  const showPriorMarker = Boolean(point && hasPriorYear && priorValue > 0);
  const innerBottom = layout.plot.top + (layout.height - layout.plot.top - layout.plot.bottom);

  return (
    <div className={`flex min-h-0 w-full flex-col gap-1 ${className}`.trim()}>
      {hasPriorYear ? <HeroChartKey color={color} /> : null}
      <div
        ref={focus.containerRef}
        className="relative min-h-0 outline-none"
        tabIndex={0}
        onMouseLeave={focus.onContainerLeave}
        onKeyDown={focus.onKeyDown}
      >
        <span id={chartId} className="sr-only">
          {points.map((item) => `${item.label} ${format(item.value)}`).join(", ")}
        </span>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className={compact ? "h-auto w-full" : "h-auto w-full max-h-[22rem] min-h-[13.5rem] lg:min-h-[17.5rem]"}
          role="img"
          aria-labelledby={chartId}
        >
          <defs>
            <linearGradient id={`${chartId}-fill`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={color} stopOpacity="0.38" />
              <stop offset="100%" stopColor={color} stopOpacity="0.04" />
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
                opacity={tick.value === 0 ? 0.9 : 0.4}
              />
              <text x={layout.plot.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-[10px] font-medium">
                {tick.label}
              </text>
            </g>
          ))}

          {layout.areaPath ? (
            <path d={layout.areaPath} fill={`url(#${chartId}-fill)`} opacity={activeIndex == null ? 1 : 0.72} />
          ) : null}
          {layout.priorPath ? (
            <path
              d={layout.priorPath}
              fill="none"
              stroke={color}
              strokeWidth={1.75}
              strokeDasharray="5 4"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity={0.45}
              pointerEvents="none"
            />
          ) : null}
          {layout.linePath ? (
            <path
              d={layout.linePath}
              fill="none"
              stroke={color}
              strokeWidth={2.25}
              strokeLinecap="round"
              strokeLinejoin="round"
              pointerEvents="none"
            />
          ) : null}

          {activeIndex != null ? (
            <ChartCrosshair
              x={node?.x ?? null}
              top={layout.plot.top}
              bottom={innerBottom}
              markerY={node?.y ?? null}
              secondaryMarkerY={showPriorMarker ? (node?.priorY ?? null) : null}
              color={color}
            />
          ) : null}

          {layout.nodes.map((item, index) => {
            const isActive = activeIndex === index;
            const idle = activeIndex == null;
            return (
              <g key={item.key} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
                <rect
                  x={item.hitX}
                  y={layout.plot.top}
                  width={item.hitWidth}
                  height={innerBottom - layout.plot.top}
                  fill="transparent"
                />
                {item.xLabel ? (
                  <text
                    x={item.x}
                    y={layout.yearRow ? layout.height - 24 : layout.height - 8}
                    textAnchor="middle"
                    className={`text-[10px] font-medium ${isActive || idle ? "fill-heading" : "fill-muted"}`}
                  >
                    {item.xLabel}
                  </text>
                ) : null}
              </g>
            );
          })}

          {layout.yearMarks.map((mark) => (
            <text
              key={mark.key}
              x={mark.x}
              y={layout.height - 8}
              textAnchor="middle"
              className="fill-muted text-[10px] font-medium"
              pointerEvents="none"
            >
              {mark.label}
            </text>
          ))}
        </svg>

        <ChartTooltip
          model={{
            open: activeIndex != null && Boolean(point),
            title: point?.tooltipLabel ?? point?.label ?? "",
            totalComparison: point ? priorYearChangeLabel(point.value, priorValue) : null,
            series: point
              ? [
                  {
                    id: "current",
                    label: "This period",
                    color,
                    value: format(point.value),
                  },
                  ...(hasPriorYear
                    ? [
                        {
                          id: "prior",
                          label: "Prior year",
                          color,
                          swatchClass: "opacity-55 ring-1 ring-inset ring-heading/25",
                          value: priorValue > 0 ? format(priorValue) : "—",
                        },
                      ]
                    : []),
                ]
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </div>
    </div>
  );
}

function HeroChartKey({ color }: { color: string }) {
  return (
    <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs font-medium text-heading">
      <li className="inline-flex items-center gap-1.5">
        <span className="inline-block h-0.5 w-4 rounded-full" style={{ backgroundColor: color }} aria-hidden />
        This period
      </li>
      <li className="inline-flex items-center gap-1.5">
        <span
          className="inline-block w-4 border-t-2 border-dashed"
          style={{ borderColor: color, opacity: 0.75 }}
          aria-hidden
        />
        Prior year
      </li>
    </ul>
  );
}

function buildHeroLayout(points: TrendPoint[], metric: ChartMetric, compact = false) {
  const width = 720;
  const height = compact ? 132 : 232;
  const axis = heroAxisPlan(points.map((point) => point.label));
  const yearRow = axis.years.length > 0;
  const plot = compact
    ? { left: 48, right: 12, top: 6, bottom: yearRow ? 34 : 20 }
    : { left: 52, right: 16, top: 8, bottom: yearRow ? 40 : 28 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const maxValue = Math.max(...points.flatMap((point) => [point.value, point.priorYearValue ?? 0]), 1);
  const yMax = niceCeil(maxValue, metric);
  const baseline = plot.top + innerH;

  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = yMax * fraction;
    return { value, y: baseline - (value / yMax) * innerH, label: compactMetricAxis(value, metric) };
  });

  const slot = innerW / Math.max(points.length, 1);
  const xAt = (index: number) =>
    points.length === 1 ? plot.left + innerW / 2 : plot.left + (index / Math.max(points.length - 1, 1)) * innerW;
  const nodes = points.map((point, index) => {
    const x = xAt(index);
    const y = baseline - (point.value / yMax) * innerH;
    const priorY = baseline - ((point.priorYearValue ?? 0) / yMax) * innerH;
    return {
      key: `${point.label}-${index}`,
      x,
      y,
      priorY,
      hitX: plot.left + slot * index,
      hitWidth: slot,
      xLabel: axis.text[index] ?? "",
    };
  });
  const yearMarks = axis.years.map((year) => ({
    key: `${year.label}-${year.from}`,
    x: (xAt(year.from) + xAt(year.to)) / 2,
    label: year.label,
  }));

  const linePath = polyPath(nodes.map((node) => ({ x: node.x, y: node.y })));
  const priorPath = points.some((point) => (point.priorYearValue ?? 0) > 0)
    ? polyPath(nodes.map((node) => ({ x: node.x, y: node.priorY })))
    : "";
  const areaPath = areaFromLine(nodes, baseline);

  return { width, height, plot, ticks, nodes, yearMarks, yearRow, linePath, priorPath, areaPath, yMax, baseline };
}

function polyPath(nodes: { x: number; y: number }[]) {
  if (nodes.length === 0) return "";
  return nodes.map((node, index) => `${index === 0 ? "M" : "L"} ${node.x} ${node.y}`).join(" ");
}

function areaFromLine(nodes: { x: number; y: number }[], baseline: number) {
  if (nodes.length === 0) return "";
  if (nodes.length === 1) {
    const node = nodes[0];
    return `M ${node.x - 8} ${baseline} L ${node.x - 8} ${node.y} L ${node.x + 8} ${node.y} L ${node.x + 8} ${baseline} Z`;
  }
  const line = nodes.map((node) => `L ${node.x} ${node.y}`).join(" ");
  const first = nodes[0];
  const last = nodes[nodes.length - 1];
  return `M ${first.x} ${baseline} ${line} L ${last.x} ${baseline} Z`;
}

const SHORT_MONTHS = new Set([
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
]);

/** A year of months stays intact. Longer ranges step every third month, with the year centered under that year. */
export function heroAxisPlan(labels: string[]) {
  const count = labels.length;
  const text = labels.map(() => "");
  const years: { from: number; to: number; label: string }[] = [];
  if (count === 0) return { text, years };

  const months = labels.map(monthFromLabel);
  const yearOf = labels.map(yearFromLabel);
  const monthly = months.every((month) => SHORT_MONTHS.has(month));
  const stride = count > 12 ? (monthly ? 3 : Math.ceil(count / 8)) : 1;
  const shown: number[] = [];
  for (let index = 0; index < count; index += stride) shown.push(index);
  if (!monthly && shown.length > 0 && shown[shown.length - 1] !== count - 1) {
    const previous = shown[shown.length - 1];
    if (count - 1 - previous <= 1) shown[shown.length - 1] = count - 1;
    else shown.push(count - 1);
  }

  for (const index of shown) text[index] = months[index] || labels[index];

  if (new Set(yearOf.filter(Boolean)).size > 1) {
    let start = 0;
    for (let n = 1; n <= shown.length; n++) {
      const year = yearOf[shown[n - 1]] ?? "";
      const next = n < shown.length ? (yearOf[shown[n]] ?? "") : "";
      if (n === shown.length || next !== year) {
        if (year) years.push({ from: shown[start], to: shown[n - 1], label: year });
        start = n;
      }
    }
  }

  return { text, years };
}

function monthFromLabel(label: string) {
  return label.replace(/\s+\d{4}$/, "").trim();
}

function yearFromLabel(label: string) {
  const match = label.match(/\d{4}$/);
  return match?.[0] ?? "";
}

function priorYearChangeLabel(current: number, prior: number) {
  if (prior <= 0) return current > 0 ? "No prior year" : null;
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs prior year`;
}

function niceCeil(value: number, metric: ChartMetric) {
  if (value <= 0) return 1;
  if (metric === "count" && value <= 10) return Math.max(Math.ceil(value), 1);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10;
  return Math.ceil(normalized / step) * step * magnitude;
}
