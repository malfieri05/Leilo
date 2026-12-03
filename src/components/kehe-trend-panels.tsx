"use client";

import { CHANNEL_COLORS } from "@/components/analytics";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function KeheTrendPanels({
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
        title="KEHE revenue over time"
        periodLabel={periodLabel}
        points={revenueTrend}
        metric="currency"
        valueColumn="Revenue"
        caption={`Sales through KEHE to retailers by ship date (${periodLabel.toLowerCase()}).`}
        emptyMessage="No KEHE through revenue in this period."
        variant="refined"
        accentColor={CHANNEL_COLORS.kehe}
      />
      <TrendTrackPanel
        title="KEHE accounts over time"
        periodLabel={periodLabel}
        points={accountsTrend}
        metric="count"
        valueColumn="Accounts"
        caption={`Distinct retailers with KEHE through orders in each bucket (${periodLabel.toLowerCase()}).`}
        emptyMessage="No KEHE retailer accounts in this period."
        variant="refined"
        accentColor={CHANNEL_COLORS.kehe}
      />
    </div>
  );
}
