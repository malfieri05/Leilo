"use client";

import { useState, type ReactNode } from "react";
import { IndustryPieChart } from "@/components/industry-pie-chart";
import type { IndustryChartSlice } from "@/components/industry-chart-slices";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";

type MixView = "bar" | "pie" | "list";

export function MixRevenuePanel({
  title,
  periodLabel,
  slices,
  chartLabel,
  children,
  bar,
  className = "",
  infoTip,
}: {
  title: string;
  periodLabel: string;
  slices: IndustryChartSlice[];
  chartLabel: string;
  children: ReactNode;
  /** Stacked bar. When set, the toggle is Bar, Pie, List and opens on Bar. */
  bar?: ReactNode;
  className?: string;
  infoTip?: string;
}) {
  const [view, setView] = useState<MixView>(bar ? "bar" : "pie");

  return (
    <Panel
      title={title}
      variant="refined"
      infoTip={infoTip}
      className={`flex min-h-[17.5rem] flex-col ${className}`.trim()}
      action={
        <span className="flex flex-wrap items-center justify-end gap-2.5">
          <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</span>
          <SlideToggle
            label={`${title} view`}
            size="compact"
            value={view}
            options={
              bar
                ? [
                    { id: "bar", label: "Bar" },
                    { id: "pie", label: "Pie" },
                    { id: "list", label: "List" },
                  ]
                : [
                    { id: "list", label: "List" },
                    { id: "pie", label: "Pie" },
                  ]
            }
            onChange={setView}
          />
        </span>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col justify-center">
        {view === "bar" && bar ? (
          bar
        ) : view === "pie" && slices.length > 0 ? (
          <IndustryPieChart
            slices={slices}
            label={chartLabel}
            layout="panel"
            className="h-full"
            sliceOutline={/sku/i.test(`${title} ${chartLabel}`) || (/product/i.test(title) && !/type/i.test(title))}
          />
        ) : (
          children
        )}
      </div>
    </Panel>
  );
}
