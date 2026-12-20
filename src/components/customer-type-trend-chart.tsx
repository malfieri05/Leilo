"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ChartCrosshair,
  ChartEmpty,
  ChartFrame,
  ChartLegend,
  ChartTooltip,
  compactMetricAxis,
  formatMetricValue,
  svgToClient,
  useChartFocus,
} from "@/components/analytics";
import type { TrendSeries } from "@/lib/sources/trend-buckets";

const SERIES_COLORS: Record<string, string> = {
  lifetime: "#94a3b8",
  total: "#38bdf8",
  key: "#34d399",
  mature: "#a3e635",
  new: "#fbbf24",
  "at-risk": "#fb923c",
  past: "#f87171",
};

export function CustomerTypeTrendChart({
  series,
  emptyMessage = "No customer types in this period.",
}: {
  series: TrendSeries[];
  emptyMessage?: string;
}) {
  const chartId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [hiddenIds, setHiddenIds] = useState<Set<string>>(() => new Set());
  const withData = useMemo(() => series.filter((item) => item.points.some((point) => point.value > 0)), [series]);
  const visible = useMemo(() => withData.filter((item) => !hiddenIds.has(item.id)), [hiddenIds, withData]);
  const layout = useMemo(() => buildLineLayout(visible), [visible]);
  const focus = useChartFocus(layout.buckets.length);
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

  const legend = (
    <ChartLegend
      items={withData.map((item) => ({
        id: item.id,
        label: item.label,
        color: SERIES_COLORS[item.id] ?? "#94a3b8",
        hidden: hiddenIds.has(item.id),
      }))}
      onToggle={(id) => {
        setHiddenIds((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      }}
      ariaLabel="Customer type legend"
    />
  );

  if (visible.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {legend}
        <ChartEmpty message="All customer types are hidden." />
      </div>
    );
  }

  const activeIndex = focus.activeIndex;
  const active = activeIndex != null ? layout.columns[activeIndex] : null;

  return (
    <div className="flex flex-col gap-3">
      {legend}
      <ChartFrame ref={focus.containerRef} tabIndex={0} onMouseLeave={focus.onContainerLeave} onKeyDown={focus.onKeyDown}>
        <svg
          ref={svgRef}
          id={chartId}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          className="h-auto w-full"
          role="img"
          aria-label="Customer type over time"
        >
          {layout.ticks.map((tick) => (
            <g key={tick.label}>
              <line
                x1={layout.plot.left}
                x2={layout.width - layout.plot.right}
                y1={tick.y}
                y2={tick.y}
                className="text-line"
                stroke="currentColor"
                strokeDasharray="3 4"
              />
              <text x={layout.plot.left - 6} y={tick.y + 3} textAnchor="end" className="fill-muted text-[10px]">
                {tick.label}
              </text>
            </g>
          ))}
          {active ? <ChartCrosshair x={active.centerX} top={layout.plot.top} bottom={layout.baseline} /> : null}
          {visible.map((item) => {
            const path = layout.paths.get(item.id) ?? "";
            const color = SERIES_COLORS[item.id] ?? "#94a3b8";
            return (
              <g key={item.id}>
                {path ? <path d={path} fill="none" stroke={color} strokeWidth="2" /> : null}
                {layout.columns.map((column, index) => {
                  const y = column.ys.get(item.id);
                  if (y == null) return null;
                  return <circle key={`${item.id}-${column.key}`} cx={column.centerX} cy={y} r={activeIndex === index ? 3.5 : 2.5} fill={color} />;
                })}
              </g>
            );
          })}
          {layout.columns.map((column, index) => (
            <g key={column.key} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
              <rect
                x={column.hitX}
                y={layout.plot.top}
                width={column.hitWidth}
                height={layout.baseline - layout.plot.top}
                fill="transparent"
              />
              <text x={column.centerX} y={layout.height - 8} textAnchor="middle" className="fill-muted text-[10px]">
                {column.label}
              </text>
            </g>
          ))}
        </svg>
        <ChartTooltip
          model={{
            open: activeIndex != null && Boolean(active),
            title: active?.tooltip ?? "",
            totalComparison: null,
            series: active
              ? visible.map((item) => ({
                  id: item.id,
                  label: item.label,
                  color: SERIES_COLORS[item.id] ?? "#94a3b8",
                  value: formatMetricValue(item.points[activeIndex ?? 0]?.value ?? 0, "count"),
                }))
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </ChartFrame>
    </div>
  );
}

function buildLineLayout(series: TrendSeries[]) {
  const width = 720;
  const height = 220;
  const plot = { left: 44, right: 8, top: 8, bottom: 26 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const points = series[0]?.points ?? [];
  const maxValue = Math.max(...series.flatMap((item) => item.points.map((point) => point.value)), 1);
  const yMax = niceCountCeil(maxValue);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => {
    const value = yMax * fraction;
    return {
      value,
      y: plot.top + innerH - (value / yMax) * innerH,
      label: compactMetricAxis(value, "count"),
    };
  });
  const slot = points.length > 0 ? innerW / points.length : innerW;
  const baseline = plot.top + innerH;
  const columns = points.map((point, index) => {
    const centerX = plot.left + slot * index + slot / 2;
    const ys = new Map<string, number>();
    let topY = baseline;
    for (const item of series) {
      const value = item.points[index]?.value ?? 0;
      const y = baseline - (value / yMax) * innerH;
      ys.set(item.id, y);
      if (y < topY) topY = y;
    }
    return {
      key: point.label,
      label: shortMonth(point.label, points),
      tooltip: point.tooltipLabel ?? point.label,
      centerX,
      hitX: plot.left + slot * index,
      hitWidth: slot,
      topY,
      ys,
    };
  });
  const paths = new Map<string, string>();
  for (const item of series) {
    const path = columns
      .map((column, index) => {
        const y = column.ys.get(item.id);
        if (y == null) return "";
        return `${index === 0 ? "M" : "L"} ${column.centerX} ${y}`;
      })
      .filter(Boolean)
      .join(" ");
    paths.set(item.id, path);
  }
  return { width, height, plot, ticks, columns, paths, baseline, buckets: points };
}

function shortMonth(label: string, all: { label: string }[]) {
  const sameYear = all.every((point) => point.label.slice(-4) === all[0]?.label.slice(-4));
  const month = label.replace(/\s+\d{4}$/, "").trim();
  if (sameYear) return month.slice(0, 3);
  return label.replace(/\s+\d{4}$/, (year) => ` ${year.slice(-2)}`);
}

function niceCountCeil(value: number) {
  if (value <= 10) return Math.max(Math.ceil(value), 1);
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const halfway = magnitude * 1.5;
  if (value > magnitude && value <= halfway) return halfway;
  return Math.ceil(value / magnitude) * magnitude;
}
