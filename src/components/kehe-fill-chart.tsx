"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  ChartCrosshair,
  ChartFrame,
  ChartTooltip,
  svgToClient,
  useChartFocus,
} from "@/components/analytics";
import type { FillWeekPoint } from "@/lib/sources/kehe-fill-model";

// Amber, violet and blue pass the dataviz palette checks (color-blind separation and 3:1 contrast) on the light
// and dark card surfaces, so ordered, shipped and fill rate read apart in both modes.
const ORDERED = "#d97706";
const SHIPPED = "#7c3aed";
const LINE = "#0284c7";

export function KeheFillChart({ weeks }: { weeks: FillWeekPoint[] }) {
  if (weeks.length === 0) {
    return <p className="text-sm text-muted">No KEHE orders in this period.</p>;
  }

  return <FillChartBody weeks={weeks} />;
}

function FillChartBody({ weeks }: { weeks: FillWeekPoint[] }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const focus = useChartFocus(weeks.length);
  const width = 720;
  const height = 240;
  const plot = { left: 52, right: 36, top: 12, bottom: 28 };
  const innerW = width - plot.left - plot.right;
  const innerH = height - plot.top - plot.bottom;
  const maxDollar = Math.max(...weeks.map((week) => Math.max(week.ordered, week.shipped)), 1);
  const baseline = plot.top + innerH;
  const slot = innerW / weeks.length;
  const barW = Math.min(12, Math.max(2, slot * 0.3));
  const yDollar = (value: number) => baseline - (value / maxDollar) * innerH;
  const yFill = (fill: number) => baseline - Math.min(1, Math.max(0, fill)) * innerH;
  const labelEvery = weeks.length > 16 ? Math.ceil(weeks.length / 8) : 1;

  let drawing = false;
  const line = weeks
    .map((week, index) => {
      if (week.fill == null) {
        drawing = false;
        return "";
      }
      const x = plot.left + slot * index + slot / 2;
      const command = `${drawing ? "L" : "M"} ${x.toFixed(1)} ${yFill(week.fill).toFixed(1)}`;
      drawing = true;
      return command;
    })
    .join(" ");

  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null);
  useLayoutEffect(() => {
    if (focus.activeIndex == null) {
      setAnchor(null);
      return;
    }
    const week = weeks[focus.activeIndex];
    if (!week) {
      setAnchor(null);
      return;
    }
    const center = plot.left + slot * focus.activeIndex + slot / 2;
    const tipY = Math.min(yDollar(week.ordered), yDollar(week.shipped), week.fill != null ? yFill(week.fill) : baseline);
    const next = svgToClient(svgRef.current, center, tipY);
    setAnchor((prev) => (prev && next && prev.x === next.x && prev.y === next.y ? prev : next));
  }, [focus.activeIndex, weeks]);

  const active = focus.activeIndex != null ? weeks[focus.activeIndex] : null;

  return (
    <figure className="flex flex-col gap-3">
      <ChartFrame ref={focus.containerRef} tabIndex={0} onMouseLeave={focus.onContainerLeave} onKeyDown={focus.onKeyDown}>
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Weekly KEHE dollars ordered, dollars shipped, and fill rate"
          className="h-auto w-full text-muted"
        >
          {[0, 0.5, 1].map((fraction) => {
            const value = maxDollar * fraction;
            const y = yDollar(value);
            return (
              <g key={fraction}>
                <line x1={plot.left} x2={width - plot.right} y1={y} y2={y} stroke="var(--gridline)" strokeWidth="1" />
                <text x={plot.left - 8} y={y + 4} textAnchor="end" fill="currentColor" fontSize="12">
                  {compactMoney(value)}
                </text>
              </g>
            );
          })}
          {[0, 0.5, 1].map((fraction) => (
            <text
              key={fraction}
              x={width - 4}
              y={plot.top + innerH - fraction * innerH + 4}
              textAnchor="end"
              fill="currentColor"
              fontSize="12"
            >
              {Math.round(fraction * 100)}%
            </text>
          ))}
          {weeks.map((week, index) => {
            const center = plot.left + slot * index + slot / 2;
            const orderedH = Math.max(baseline - yDollar(week.ordered), week.ordered > 0 ? 1 : 0);
            const shippedH = Math.max(baseline - yDollar(week.shipped), week.shipped > 0 ? 1 : 0);
            return (
              <g key={week.week} className="cursor-pointer" onPointerEnter={() => focus.focusBucket(index, "pointer")}>
                <rect x={plot.left + slot * index} y={plot.top} width={slot} height={innerH} fill="transparent" />
                <rect x={center - barW - 1} y={baseline - orderedH} width={barW} height={orderedH} fill={ORDERED} rx="3" />
                <rect x={center + 1} y={baseline - shippedH} width={barW} height={shippedH} fill={SHIPPED} rx="3" />
                {index % labelEvery === 0 ? (
                  <text x={center} y={height - 8} textAnchor="middle" fill="currentColor" fontSize="12">
                    {shortWeek(week.week)}
                  </text>
                ) : null}
              </g>
            );
          })}
          {line ? <path d={line} fill="none" stroke={LINE} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" pointerEvents="none" /> : null}
          {weeks.map((week, index) => {
            if (week.fill == null) return null;
            const x = plot.left + slot * index + slot / 2;
            return <circle key={`fill-${week.week}`} cx={x} cy={yFill(week.fill)} r="3.15" fill={LINE} pointerEvents="none" />;
          })}
          {focus.activeIndex != null && active ? (
            <ChartCrosshair
              x={plot.left + slot * focus.activeIndex + slot / 2}
              top={plot.top}
              bottom={baseline}
              markerY={Math.min(
                yDollar(active.ordered),
                yDollar(active.shipped),
                active.fill != null ? yFill(active.fill) : baseline,
              )}
              color={LINE}
            />
          ) : null}
        </svg>
        <ChartTooltip
          model={{
            open: Boolean(active),
            title: active ? weekTitle(active.week) : "",
            series: active
              ? [
                  { id: "ordered", label: "$ ordered", color: ORDERED, value: compactMoney(active.ordered) },
                  { id: "shipped", label: "$ shipped", color: SHIPPED, value: compactMoney(active.shipped) },
                  {
                    id: "fill",
                    label: "Fill rate",
                    color: LINE,
                    value: active.fill == null ? "—" : `${(active.fill * 100).toFixed(1)}%`,
                  },
                ]
              : [],
          }}
          anchorX={anchor?.x ?? null}
          anchorY={anchor?.y ?? null}
        />
      </ChartFrame>
      <figcaption className="flex flex-wrap gap-4 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: ORDERED }} /> $ ordered
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: SHIPPED }} /> $ shipped
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full" style={{ background: LINE }} /> Fill rate
        </span>
      </figcaption>
    </figure>
  );
}

function shortWeek(iso: string) {
  const [, month, day] = iso.split("-");
  return `${Number(month)}/${Number(day)}`;
}

function weekTitle(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function compactMoney(value: number) {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1)}M`;
  if (value >= 1000) return `$${Math.round(value / 1000)}k`;
  return `$${Math.round(value)}`;
}
