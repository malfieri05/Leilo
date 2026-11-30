"use client";

import { TrendTrackPanel } from "@/components/trend-track-panel";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function DirectRevenueTrack({ points, periodLabel }: { points: TrendPoint[]; periodLabel: string }) {
  return (
    <TrendTrackPanel
      title="Direct revenue over time"
      periodLabel={periodLabel}
      points={points}
      metric="currency"
      valueColumn="Revenue"
      caption={`Direct revenue by ship date for ${periodLabel.toLowerCase()}.`}
      emptyMessage="No Direct revenue in this period."
      variant="refined"
    />
  );
}