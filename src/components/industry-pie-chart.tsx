"use client";

import { useState } from "react";
import type { IndustryChartSlice } from "@/components/industry-chart-slices";

/** Revenue share pie with a compact legend — sits above industry tables. */
export function IndustryPieChart({
  slices,
  label = "Revenue by industry type",
  className,
  layout = "default",
}: {
  slices: IndustryChartSlice[];
  label?: string;
  className?: string;
  layout?: "default" | "panel";
}) {
  const [hovered, setHovered] = useState<string | null>(null);

  if (slices.length === 0) return <p className="text-sm text-muted">No revenue to chart.</p>;

  const gradient = conicGradient(slices, hovered);
  const described = slices.map((slice) => `${slice.label} ${percent(slice.share)}`).join(", ");
  const panel = layout === "panel";

  return (
    <div
      className={`flex w-full flex-col gap-5 sm:flex-row sm:items-center sm:gap-4 ${
        panel ? "sm:min-h-[11.5rem]" : "sm:items-stretch"
      } ${className ?? (panel ? "" : "mb-10")}`}
      onMouseLeave={() => setHovered(null)}
    >
      <ul
        className={`min-w-0 space-y-0.5 ${panel ? "flex-1" : "w-full max-w-md shrink-0"}`}
        role="list"
      >
        {slices.map((slice) => {
          const active = hovered === slice.label;
          return (
            <li
              key={slice.label}
              className={`grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 rounded-md px-2 py-1.5 text-sm transition-colors ${
                active ? "bg-sand" : "hover:bg-sand"
              }`}
              onMouseEnter={() => setHovered(slice.label)}
              onFocus={() => setHovered(slice.label)}
              onBlur={() => setHovered(null)}
              tabIndex={0}
            >
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm ring-2 ring-transparent transition-shadow"
                style={{
                  backgroundColor: slice.color,
                  boxShadow: active ? `0 0 0 2px ${slice.color}` : undefined,
                }}
                aria-hidden
              />
              <span className="min-w-0 truncate font-medium text-heading" title={slice.label}>
                {slice.label}
              </span>
              <span className="whitespace-nowrap pl-2 text-right text-muted tabular-nums">
                {percent(slice.share)} · {money(slice.revenue)}
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex shrink-0 items-center justify-center sm:justify-end">
        <div
          className={`relative aspect-square transition-[filter,transform] duration-200 ${
            panel ? "h-40 w-40 sm:h-44 sm:w-44" : "min-h-28 h-40 w-40 sm:h-full sm:w-auto"
          } ${hovered ? "drop-shadow-[0_8px_20px_rgba(15,23,42,0.12)]" : ""}`}
          role="img"
          aria-label={`${label}: ${described}`}
        >
          <div
            className="h-full w-full rounded-full shadow-[inset_0_0_0_1px_rgba(15,23,42,0.08)] transition-[background] duration-200"
            style={{ background: gradient }}
          />
          <div className={`absolute inset-[26%] rounded-full ${panel ? "bg-paper" : "bg-cream"}`} aria-hidden />
        </div>
      </div>
    </div>
  );
}

function conicGradient(slices: IndustryChartSlice[], hovered: string | null) {
  const totalShare = slices.reduce((sum, slice) => sum + slice.share, 0) || 1;
  let cursor = 0;
  const stops = slices.map((slice) => {
    const width = (slice.share / totalShare) * 100;
    const start = cursor;
    cursor += width;
    const color = gradientSliceColor(slice, hovered);
    return `${color} ${start.toFixed(2)}% ${cursor.toFixed(2)}%`;
  });
  return `conic-gradient(${stops.join(", ")})`;
}

function gradientSliceColor(slice: IndustryChartSlice, hovered: string | null) {
  if (!hovered) return slice.color;
  if (slice.label === hovered) return slice.color;
  return `color-mix(in srgb, ${slice.color} 24%, #faf9f7)`;
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function percent(share: number) {
  return `${Math.round(share * 100)}%`;
}