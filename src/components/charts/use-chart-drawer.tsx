"use client";

import { useState, type ReactNode } from "react";
import { loadChartLocationsAction } from "@/app/(dashboard)/sales/chart-actions";
import { RecordDrawer } from "@/components/record-drawer";
import type { ChartPick, ChartScope } from "@/lib/charts/load";

type Open = { pick: ChartPick; title: string; summary: string };

/** The locations behind a bar or a state, in the same drawer the tiles open. */
export function useChartDrawer(scope: ChartScope, periodLabel: string): { open: (next: Open) => void; drawer: ReactNode } {
  const [active, setActive] = useState<Open | null>(null);
  return {
    open: setActive,
    drawer: active ? (
      <RecordDrawer
        key={JSON.stringify(active.pick)}
        load={() => loadChartLocationsAction(scope, active.pick)}
        title={active.title}
        summary={active.summary}
        revenueHeader={`Revenue, ${periodLabel}`}
        hideColumns={["status"]}
        region={scope.region}
        periodLabel={periodLabel}
        channel={scope.channel}
        onClose={() => setActive(null)}
      />
    ) : null,
  };
}
