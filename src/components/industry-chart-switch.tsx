"use client";

import { useState, type ReactNode } from "react";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";

export function IndustryChartSwitch({
  title,
  periodLabel,
  pie,
  bar,
  children,
}: {
  title: string;
  periodLabel?: string;
  pie: ReactNode;
  bar: ReactNode;
  children?: ReactNode;
}) {
  const [view, setView] = useState<"pie" | "bar">("pie");

  return (
    <Panel
      title={title}
      variant="refined"
      action={
        <span className="flex flex-wrap items-center justify-end gap-2.5">
          {periodLabel ? (
            <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</span>
          ) : null}
          <SlideToggle
            label="Industry type chart"
            size="compact"
            value={view}
            options={[
              { id: "pie", label: "Pie" },
              { id: "bar", label: "Bar" },
            ]}
            onChange={setView}
          />
        </span>
      }
    >
      {view === "bar" ? bar : pie}
      {children}
    </Panel>
  );
}
