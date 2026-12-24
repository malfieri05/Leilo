"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { RecordDrawer } from "@/components/record-drawer";
import type { MetricKey } from "@/lib/metric-records-model";
import type { ChannelKey, RegionKey, ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import { restoredView, saveView } from "@/lib/view-restore";

export type MetricOpenInput = {
  metric: MetricKey;
  title: string;
  tileValue: number;
  tileKind: "count" | "money";
  segment?: string | null;
};

type SalesMetricContextValue = {
  openMetric: (input: MetricOpenInput) => void;
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
};

const DRAWER_VIEW = "metric-drawer";

const SalesMetricContext = createContext<SalesMetricContextValue | null>(null);

export function SalesMetricProvider({
  query,
  period,
  today,
  children,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  children: ReactNode;
}) {
  // Back from a page opened in the drawer reopens the drawer.
  const [open, setOpen] = useState<MetricOpenInput | null>(() => restoredView<MetricOpenInput>(DRAWER_VIEW));
  const openMetric = useCallback((input: MetricOpenInput) => setOpen(input), []);
  useEffect(() => saveView(DRAWER_VIEW, open), [open]);
  const value = useMemo(() => ({ openMetric, query, period, today }), [openMetric, query, period, today]);
  return (
    <SalesMetricContext.Provider value={value}>
      {children}
      {open ? (
        <RecordDrawer
          key={[open.metric, open.segment, query.region, query.channel, query.partner, period.from, period.to].join("|")}
          bookmarkable
          request={{
            metric: open.metric,
            region: query.region,
            from: period.from,
            to: period.to,
            channel: query.channel,
            partner: query.partner,
            today,
            segment: open.segment ?? null,
          }}
          title={open.title}
          tileValue={open.tileValue}
          tileKind={open.tileKind}
          region={query.region}
          periodLabel={period.label}
          channel={query.channel}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </SalesMetricContext.Provider>
  );
}

export function useSalesMetric() {
  return useContext(SalesMetricContext);
}

export function regionChip(region: RegionKey) {
  if (region === "california") return "California";
  if (region === "southeast") return "Southeast";
  return "Nationwide";
}

export function channelChip(channel: ChannelKey) {
  if (channel === "direct") return "Direct";
  if (channel === "kehe") return "KEHE";
  if (channel === "dsd") return "DSD";
  if (channel === "unfi") return "UNFI";
  return "All channels";
}
