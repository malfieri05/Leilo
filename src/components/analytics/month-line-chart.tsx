"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChartCrosshair } from "@/components/analytics/chart-crosshair";
import { ChartEmpty } from "@/components/analytics/chart-empty";
import { CURRENT_PERIOD_LINE } from "@/components/analytics/chart-palette";
import { svgToClient } from "@/components/analytics/chart-svg";
import { ChartTooltip } from "@/components/analytics/chart-tooltip";
import { niceTicks } from "@/components/analytics/nice-ticks";
import { useChartFocus } from "@/components/analytics/use-chart-focus";

export type MonthPoint = {
  key: string;
  /** "Dec 2026" */
  label: string;
  /** Null leaves a gap: nothing to measure that month. */
  value: number | null;
  /** Extra tooltip line, such as the PODs behind a rate. */
  note?: string;
};

/** One line by month. Drawn at the width it gets, so labels stay readable in a narrow small multiple. */
export function MonthLineChart({
  points,
  label,
  format,
  axisFormat = format,
  color = CURRENT_PERIOD_LINE,
  height = 200,
  emptyMessage = "No data in these months to chart.",
}: {
  points: MonthPoint[];
  /** What the line measures, for the tooltip and screen readers. */
  label: string;
  format: (value: number) => string;
  axisFormat?: (value: number) => string;
  color?: string;
  height?: number;
  emptyMessage?: string;
}) {
  const id = useId();
  const svgRef = useRef<SVGSVGElement>(null);
  const [width, setWidth] = useState(560);
  const { containerRef, ...focus } = useChartFocus(points.length);
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  const hasData = points.some((point) => (point.value ?? 0) > 0);

  useEffect(() => {
    const frame = containerRef.current;
    if (!frame) return;
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.round(entry.contentRect.width);
      if (next > 0) setWidth(next);
    });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [containerRef, hasData]);

  const layout = useMemo(() => {
    const ticks = niceTicks(Math.max(0, ...points.map((point) => point.value ?? 0)));
    const max = ticks[ticks.length - 1];
    const left = Math.max(...ticks.map((tick) => axisFormat(tick).length)) * 7 + 10;
    const plot = { left, right: 12, top: 10, bottom: 24 };
    const slot = (width - plot.left - plot.right) / Math.max(points.length - 1, 1);
    const y = (value: number) => plot.top + (height - plot.top - plot.bottom) * (1 - value / max);
    const nodes = points.map((point, index) => ({
      x: points.length === 1 ? (plot.left + width - plot.right) / 2 : plot.left + slot * index,
      y: point.value == null ? null : y(point.value),
    }));
    const path = nodes
      .flatMap((node, index) => (node.y == null ? [] : [`${nodes[index - 1]?.y == null ? "M" : "L"} ${node.x} ${node.y}`]))
      .join(" ");
    // Month labels are about 26px wide; skip some when they would touch. The last month always shows.
    const step = Math.max(1, Math.ceil(34 / Math.max(slot, 1)));
    return {
      plot,
      slot,
      nodes,
      path,
      ticks: ticks.map((value) => ({ value, y: y(value) })),
      showLabel: (index: number) => (points.length - 1 - index) % step === 0,
    };
  }, [axisFormat, height, points, width]);

  useLayoutEffect(() => {
    const node = focus.activeIndex == null ? null : layout.nodes[focus.activeIndex];
    setAnchor(node ? svgToClient(svgRef.current, node.x, node.y ?? layout.plot.top) : null);
  }, [focus.activeIndex, layout]);

  if (!hasData) return <ChartEmpty message={emptyMessage} />;

  const active = focus.activeIndex == null ? null : points[focus.activeIndex];
  const activeNode = focus.activeIndex == null ? null : layout.nodes[focus.activeIndex];
  const bottom = height - layout.plot.bottom;

  return (
    <div
      ref={containerRef}
      className="relative w-full rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-sky/50"
      tabIndex={0}
      onMouseLeave={focus.onContainerLeave}
      onKeyDown={focus.onKeyDown}
    >
      <span id={id} className="sr-only">
        {`${label}: ${points.map((point) => `${point.label} ${point.value == null ? "no data" : format(point.value)}`).join(", ")}`}
      </span>
      <svg ref={svgRef} viewBox={`0 0 ${width} ${height}`} width="100%" height={height} role="img" aria-labelledby={id}>
        {layout.ticks.map((tick) => (
          <g key={tick.value}>
            <line x1={layout.plot.left} x2={width - layout.plot.right} y1={tick.y} y2={tick.y} stroke="var(--gridline)" strokeWidth={1} />
            <text x={layout.plot.left - 8} y={tick.y + 4} textAnchor="end" className="fill-muted text-xs font-medium">
              {axisFormat(tick.value)}
            </text>
          </g>
        ))}
        <path d={layout.path} fill="none" stroke={color} strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
        {layout.nodes.map((node, index) =>
          node.y == null ? null : (
            <circle key={points[index].key} cx={node.x} cy={node.y} r={3.5} fill={color} stroke="var(--surface)" strokeWidth={1.5} />
          ),
        )}
        <ChartCrosshair x={activeNode?.x ?? null} top={layout.plot.top} bottom={bottom} markerY={activeNode?.y ?? null} color={color} />
        {points.map((point, index) => (
          <g key={point.key}>
            {layout.showLabel(index) ? (
              <text
                x={layout.nodes[index].x}
                y={height - 6}
                textAnchor={index === points.length - 1 && points.length > 1 ? "end" : "middle"}
                dx={index === points.length - 1 && points.length > 1 ? 10 : 0}
                className="fill-muted text-xs font-medium"
              >
                {point.label.slice(0, 3)}
              </text>
            ) : null}
            <rect
              x={layout.nodes[index].x - layout.slot / 2}
              y={0}
              width={Math.max(layout.slot, 1)}
              height={height}
              fill="transparent"
              onPointerEnter={() => focus.focusBucket(index, "pointer")}
            />
          </g>
        ))}
      </svg>
      <ChartTooltip
        model={{
          open: Boolean(active),
          title: active?.label ?? "",
          series: active
            ? [
                { id: "value", label, color, value: active.value == null ? "—" : format(active.value) },
                ...(active.note ? [{ id: "note", label: active.note, value: "" }] : []),
              ]
            : [],
        }}
        anchorX={anchor?.x ?? null}
        anchorY={anchor?.y ?? null}
        density="compact"
      />
    </div>
  );
}
