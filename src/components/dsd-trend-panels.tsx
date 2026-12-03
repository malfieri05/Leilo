"use client";

import { CHANNEL_COLORS } from "@/components/analytics";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function DsdTrendPanels({
  revenueTrend,
  accountsTrend,
  periodLabel,
}: {
  revenueTrend: TrendPoint[];
  accountsTrend: TrendPoint[];
  periodLabel: string;
}) {
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <TrendTrackPanel
        title="DSD revenue over time"
        periodLabel={periodLabel}
        points={revenueTrend}
        metric="currency"
        valueColumn="Revenue"
        caption={`Sales through DSD partners to retailers by ship date (${periodLabel.toLowerCase()}).`}
        emptyMessage="No DSD through revenue in this period."
        variant="refined"
        accentColor={CHANNEL_COLORS.dsd}
      />
      <TrendTrackPanel
        title="DSD accounts over time"
        periodLabel={periodLabel}
        points={accountsTrend}
        metric="count"
        valueColumn="Accounts"
        caption={`Distinct retailers with DSD through orders in each bucket (${periodLabel.toLowerCase()}).`}
        emptyMessage="No DSD retailer accounts in this period."
        variant="refined"
        accentColor={CHANNEL_COLORS.dsd}
      />
    </div>
  );
}