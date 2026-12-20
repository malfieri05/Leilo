"use client";

import { CHANNEL_COLORS } from "@/components/analytics";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { DIRECT_REVENUE_TREND_TIP } from "@/lib/sales-card-info";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function DirectRevenueTrack({ points, periodLabel }: { points: TrendPoint[]; periodLabel: string }) {
  return (
    <TrendTrackPanel
      title="Direct revenue over time"
      infoTip={DIRECT_REVENUE_TREND_TIP}
      periodLabel={periodLabel}
      points={points}
      metric="currency"
      valueColumn="Revenue"
      caption={`Direct revenue by ship date for ${periodLabel.toLowerCase()}.`}
      emptyMessage="No Direct revenue in this period."
      variant="refined"
      accentColor={CHANNEL_COLORS.direct}
    />
  );
}