"use client";

import { useState } from "react";
import { Panel } from "@/components/panel";
import { RevenueTrendChart, type TrendChartMetric } from "@/components/revenue-trend-chart";
import { SlideToggle } from "@/components/slide-toggle";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

type ViewMode = "chart" | "table";

export function TrendTrackPanel({
  title,
  periodLabel,
  points,
  metric,
  valueColumn,
  caption,
  emptyMessage,
}: {
  title: string;
  periodLabel: string;
  points: TrendPoint[];
  metric: TrendChartMetric;
  valueColumn: string;
  caption: string;
  emptyMessage?: string;
}) {
  const [mode, setMode] = useState<ViewMode>("chart");

  return (
    <Panel
      title={title}
      action={
        <span className="flex flex-wrap items-center justify-end gap-3">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{periodLabel}</span>
          <SlideToggle
            label={`${title} view`}
            value={mode}
            options={[
              { id: "chart", label: "Chart" },
              { id: "table", label: "Table" },
            ]}
            onChange={setMode}
          />
        </span>
      }
    >
      <p className="mb-4 text-sm text-muted">{caption}</p>
      {mode === "chart" ? (
        <RevenueTrendChart points={points} metric={metric} emptyMessage={emptyMessage} />
      ) : (
        <TrendTable points={points} valueColumn={valueColumn} metric={metric} emptyMessage={emptyMessage} />
      )}
    </Panel>
  );
}

function TrendTable({
  points,
  valueColumn,
  metric,
  emptyMessage,
}: {
  points: TrendPoint[];
  valueColumn: string;
  metric: TrendChartMetric;
  emptyMessage?: string;
}) {
  if (points.length === 0) {
    return <p className="text-sm text-muted">{emptyMessage ?? "No data in this period."}</p>;
  }
  return (
    <table className="w-full text-left text-sm">
      <thead className="text-xs uppercase tracking-[0.12em] text-muted">
        <tr>
          <th className="pb-3 font-medium">Period</th>
          <th className="pb-3 font-medium">{valueColumn}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.label} className="border-t border-line">
            <td className="py-2 font-medium">{point.label}</td>
            <td className="py-2 tabular-nums">{formatValue(point.value, metric)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function formatValue(value: number, metric: TrendChartMetric) {
  if (metric === "count") return value.toLocaleString();
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}