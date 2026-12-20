"use client";

import { useState, type ReactNode } from "react";
import { Panel } from "@/components/panel";
import { SlideToggle } from "@/components/slide-toggle";

export function IndustryChartSwitch({
  title,
  periodLabel,
  pie,
  list,
  infoTip,
}: {
  title: string;
  periodLabel?: string;
  pie: ReactNode;
  list: ReactNode;
  infoTip?: string;
}) {
  const [view, setView] = useState<"pie" | "list">("pie");

  return (
    <Panel
      title={title}
      variant="refined"
      infoTip={infoTip}
      action={
        <span className="flex flex-wrap items-center justify-end gap-2.5">
          {periodLabel ? (
            <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</span>
          ) : null}
          <SlideToggle
            label="Industry type view"
            size="compact"
            value={view}
            options={[
              { id: "pie", label: "Pie" },
              { id: "list", label: "List" },
            ]}
            onChange={setView}
          />
        </span>
      }
    >
      {view === "list" ? list : pie}
    </Panel>
  );
}
