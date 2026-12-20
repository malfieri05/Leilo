"use client";

import { useState, type ReactNode } from "react";
import { Panel } from "@/components/panel";
import { ChartEmpty, formatMetricValue } from "@/components/analytics";
import { RevenueTrendChart, type AxisCeiling, type TrendChartMetric } from "@/components/revenue-trend-chart";
import { SlideToggle } from "@/components/slide-toggle";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

type ViewMode = "chart" | "table";

export function TrendTrackPanel({
  title,
  periodLabel,
  points,
  periodTotal,
  metric,
  valueColumn,
  caption,
  emptyMessage,
  variant = "default",
  accentColor,
  className,
  actionExtra,
  infoTip,
  axisCeiling,
}: {
  title: string;
  periodLabel: string;
  points: TrendPoint[];
  /** When set, Period total shows this instead of summing bucket values. */
  periodTotal?: number;
  metric: TrendChartMetric;
  valueColumn: string;
  caption?: string;
  emptyMessage?: string;
  variant?: "default" | "refined";
  accentColor?: string;
  className?: string;
  /** Extra controls before Chart/Table (e.g. Locations | Accounts). */
  actionExtra?: ReactNode;
  infoTip?: string;
  axisCeiling?: AxisCeiling;
}) {
  const [mode, setMode] = useState<ViewMode>("chart");

  return (
    <Panel
      className={className}
      variant={variant}
      title={title}
      infoTip={infoTip}
      action={
        <span className="flex flex-wrap items-center justify-end gap-2.5">
          <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">{periodLabel}</span>
          {actionExtra}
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
      {caption ? <p className="mb-4 text-sm leading-relaxed text-muted">{caption}</p> : null}
      {mode === "chart" ? (
        <RevenueTrendChart
          points={points}
          periodTotal={periodTotal}
          metric={metric}
          emptyMessage={emptyMessage}
          accentColor={accentColor}
          axisCeiling={axisCeiling}
        />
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
    return <ChartEmpty message={emptyMessage ?? "No data in this period."} />;
  }
  return (
    <table className="sales-table w-full text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">Period</th>
          <th className="pb-2">{valueColumn}</th>
        </tr>
      </thead>
      <tbody>
        {points.map((point) => (
          <tr key={point.label}>
            <td className="font-medium text-heading">{point.label}</td>
            <td className="tabular text-ink">{formatValue(point.value, metric)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function formatValue(value: number, metric: TrendChartMetric) {
  return formatMetricValue(value, metric);
}
