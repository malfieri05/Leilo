"use client";

import { useRef, useState } from "react";
import { ChartEmpty, ChartTooltip, formatCurrency } from "@/components/analytics";
import type { IndustryChartSlice } from "@/components/industry-chart-slices";

export function IndustryPieChart({
  slices,
  label = "Revenue by industry type",
  className,
  layout = "default",
  sliceOutline = false,
}: {
  slices: IndustryChartSlice[];
  label?: string;
  className?: string;
  layout?: "default" | "panel";
  /** Hover card border uses the slice color. SKU mix charts turn this on. */
  sliceOutline?: boolean;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; flipY: number } | null>(null);
  const donutRef = useRef<HTMLDivElement>(null);

  if (slices.length === 0) return <ChartEmpty message="No revenue to chart." />;

  const panel = layout === "panel";
  const gradient = conicGradient(slices, hovered, panel ? "var(--paper)" : "var(--cream)");
  const described = slices.map((slice) => `${slice.label} ${percent(slice.share)}`).join(", ");
  const active = hovered ? slices.find((slice) => slice.label === hovered) : null;
  const chartSize = panel
    ? "h-44 w-44 @min-[40rem]:h-52 @min-[40rem]:w-52"
    : "h-32 w-32 sm:h-36 sm:w-36";
  const sideBySide = panel
    ? "@min-[40rem]:grid @min-[40rem]:grid-cols-[minmax(0,1fr)_auto] @min-[40rem]:items-center @min-[40rem]:gap-x-5 @min-[40rem]:min-h-[14rem]"
    : "sm:grid sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:gap-x-6";
  const donutAlign = panel ? "@min-[40rem]:justify-end @min-[40rem]:pl-1" : "sm:justify-end sm:pl-2";

  function focusSlice(slice: IndustryChartSlice, el: HTMLElement | null) {
    setHovered(slice.label);
    if (el) {
      const rect = el.getBoundingClientRect();
      setAnchor({ x: rect.right, y: rect.top, flipY: rect.bottom });
    } else if (donutRef.current) {
      const rect = donutRef.current.getBoundingClientRect();
      setAnchor({ x: rect.left + rect.width / 2, y: rect.top, flipY: rect.bottom });
    }
  }

  const chart = (
    <div
      className={`flex w-full min-w-0 flex-col gap-5 ${sideBySide} ${className ?? (panel ? "" : "mb-10")}`}
      onMouseLeave={() => {
        setHovered(null);
        setAnchor(null);
      }}
    >
      <ul className="min-w-0 space-y-0.5" role="list">
        {slices.map((slice) => {
          const isActive = hovered === slice.label;
          return (
            <li
              key={slice.label}
              className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-md px-2 py-1.5 text-sm transition-colors duration-150 motion-reduce:transition-none ${
                isActive ? "bg-sand" : "hover:bg-sand"
              }`}
              onPointerEnter={(event) => focusSlice(slice, event.currentTarget)}
              onFocus={(event) => focusSlice(slice, event.currentTarget)}
              onBlur={() => {
                setHovered(null);
                setAnchor(null);
              }}
              tabIndex={0}
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                style={{
                  backgroundColor: slice.color,
                  boxShadow: isActive ? `0 0 0 2px ${slice.color}` : undefined,
                }}
                aria-hidden
              />
              <span className={`min-w-0 font-medium text-heading ${panel ? "text-pretty" : "truncate"}`}>{slice.label}</span>
              <span className="whitespace-nowrap pl-2 text-right text-muted tabular-nums">
                {percent(slice.share)} · {formatCurrency(slice.revenue)}
              </span>
            </li>
          );
        })}
      </ul>
      <div className={`flex shrink-0 items-center justify-center ${donutAlign}`}>
        <div
          ref={donutRef}
          className={`relative aspect-square shrink-0 ${chartSize} ${hovered ? "drop-shadow-[0_8px_20px_rgba(15,23,42,0.12)]" : ""}`}
          role="img"
          aria-label={`${label}: ${described}`}
        >
          <div
            className="h-full w-full rounded-full shadow-[inset_0_0_0_1px_rgba(15,23,42,0.08)]"
            style={{ background: gradient }}
          />
          <div className={`absolute inset-[26%] rounded-full ${panel ? "bg-paper" : "bg-cream"}`} aria-hidden />
        </div>
      </div>

      <ChartTooltip
        model={{
          open: Boolean(active && anchor),
          title: active?.label ?? "",
          total: active ? formatCurrency(active.revenue) : undefined,
          totalComparison: active ? `${percent(active.share)} of mix` : null,
        }}
        align="end"
        anchorX={anchor?.x ?? null}
        anchorY={anchor?.y ?? null}
        flipY={anchor?.flipY ?? null}
        borderColor={sliceOutline ? (active?.color ?? null) : null}
      />
    </div>
  );

  if (!panel) return chart;

  return <div className={`@container w-full min-w-0 ${className ?? ""}`}>{chart}</div>;
}

function conicGradient(slices: IndustryChartSlice[], hovered: string | null, gapColor: string) {
  const totalShare = slices.reduce((sum, slice) => sum + slice.share, 0) || 1;
  // Thin separator between slices (about 2px on a 144px donut). Skipped for a single slice.
  const gap = slices.length > 1 ? 0.7 : 0;
  let cursor = 0;
  const stops = slices.flatMap((slice) => {
    const width = (slice.share / totalShare) * 100;
    const start = cursor;
    cursor += width;
    const color = gradientSliceColor(slice, hovered);
    const colorEnd = Math.max(start, cursor - gap);
    const parts = [`${color} ${start.toFixed(2)}% ${colorEnd.toFixed(2)}%`];
    if (gap > 0) parts.push(`${gapColor} ${colorEnd.toFixed(2)}% ${cursor.toFixed(2)}%`);
    return parts;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function gradientSliceColor(slice: IndustryChartSlice, hovered: string | null) {
  if (!hovered) return slice.color;
  if (slice.label === hovered) return slice.color;
  return `color-mix(in srgb, ${slice.color} 28%, var(--cream))`;
}

function percent(share: number) {
  return `${Math.round(share * 100)}%`;
}