"use client";

import { useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { compactMetricAxis, formatMetricValue } from "@/components/analytics/chart-format";
import { svgToClient } from "@/components/analytics/chart-svg";
import { ChartTooltip } from "@/components/analytics/chart-tooltip";
import { niceCeil } from "@/components/analytics/hero-area-chart";
import { useChartFocus } from "@/components/analytics/use-chart-focus";

export type GroupedBarSeries = { id: string; label: string; color: string };
export type GroupedBarPoint = { label: string; tooltipLabel?: string; values: number[] };

const WIDTH = 720;
const HEIGHT = 232;
const PLOT = { left: 52, right: 16, top: 8, bottom: 28 };
const BASELINE = HEIGHT - PLOT.bottom;
const BAR_GAP = 2;
const MAX_BAR = 18;

/** Side-by-side bars per bucket on one dollar axis. `values` follow the order of `series`. */
export function GroupedBarChart({ points, series }: { points: GroupedBarPoint[]; series: GroupedBarSeries[] }) {
  const chartId = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const { containerRef, activeIndex: active, focusBucket, onContainerLeave, onKeyDown } = useChartFocus(points.length);
  const format = (value: number) => formatMetricValue(value, "currency");

  const layout = useMemo(() => {
    const yMax = niceCeil(Math.max(1, ...points.flatMap((point) => point.values)), "currency");
    const innerHeight = BASELINE - PLOT.top;
    const slot = (WIDTH - PLOT.left - PLOT.right) / Math.max(points.length, 1);
    const bar = Math.min(MAX_BAR, (slot * 0.7 - BAR_GAP * (series.length - 1)) / series.length);
    const group = bar * series.length + BAR_GAP * (series.length - 1);
    return {
      ticks: [0, 0.25, 0.5, 0.75, 1].map((part) => ({
        y: BASELINE - part * innerHeight,
        label: compactMetricAxis(yMax * part, "currency"),
      })),
      slot,
      buckets: points.map((point, index) => {
        const center = PLOT.left + slot * (index + 0.5);
        const heights = point.values.map((value) => (Math.max(value, 0) / yMax) * innerHeight);
        return {
          center,
          top: BASELINE - Math.max(0, ...heights),
          bars: heights.map((height, at) => barPath(center - group / 2 + at * (bar + BAR_GAP), bar, height)),
        };
      }),
    };
  }, [points, series.length]);

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    const bucket = active == null ? null : layout.buckets[active];
    setAnchor(bucket ? svgToClient(svgRef.current, bucket.center, bucket.top) : null);
  }, [active, layout]);

  const point = active == null ? null : points[active];

  return (
    <div className="flex min-h-0 w-full flex-col gap-1">
      <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-xs font-medium text-heading">
        {series.map((item) => (
          <li key={item.id} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} aria-hidden />
            {item.label}
          </li>
        ))}
      </ul>
      <div
        ref={containerRef}
        className="relative min-h-0 outline-none"
        tabIndex={0}
        onMouseLeave={onContainerLeave}
        onKeyDown={onKeyDown}
      >
        <span id={chartId} className="sr-only">
          {points
            .map((item) => `${item.label}: ${series.map((s, at) => `${s.label} ${format(item.values[at] ?? 0)}`).join(", ")}`)
            .join("; ")}
        </span>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          className="h-auto max-h-[22rem] min-h-[13.5rem] w-full lg:min-h-[17.5rem]"
          role="img"
          aria-labelledby={chartId}
        >
          {layout.ticks.map((tick) => (
            <g key={tick.y}>
              <line x1={PLOT.left} x2={WIDTH - PLOT.right} y1={tick.y} y2={tick.y} stroke="var(--gridline)" strokeWidth={1} />
              <text x={PLOT.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-xs font-medium">
                {tick.label}
              </text>
            </g>
          ))}
          {layout.buckets.map((bucket, index) => (
            <g
              key={points[index].label}
              className="cursor-pointer"
              opacity={active == null || active === index ? 1 : 0.5}
              onPointerEnter={() => focusBucket(index, "pointer")}
            >
              <rect
                x={bucket.center - layout.slot / 2}
                y={PLOT.top}
                width={layout.slot}
                height={BASELINE - PLOT.top}
                fill="transparent"
              />
              {bucket.bars.map((path, at) =>
                path ? <path key={series[at].id} d={path} fill={series[at].color} pointerEvents="none" /> : null,
              )}
              <text
                x={bucket.center}
                y={HEIGHT - 8}
                textAnchor="middle"
                className={`text-xs font-medium ${active === index ? "fill-heading" : "fill-muted"}`}
              >
                {points[index].label}
              </text>
            </g>
          ))}
        </svg>
        <ChartTooltip
          model={{
            open: point != null,
            title: point?.tooltipLabel ?? point?.label ?? "",
            series: point
              ? series.map((item, at) => ({
                  id: item.id,
                  label: item.label,
                  color: item.color,
                  value: format(point.values[at] ?? 0),
                }))
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </div>
    </div>
  );
}

/** Square at the baseline, rounded at the value end. */
function barPath(x: number, width: number, height: number) {
  if (height <= 0) return "";
  const radius = Math.min(4, width / 2, height);
  const top = BASELINE - height;
  return `M ${x} ${BASELINE} V ${top + radius} Q ${x} ${top} ${x + radius} ${top} H ${x + width - radius} Q ${x + width} ${top} ${x + width} ${top + radius} V ${BASELINE} Z`;
}
