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
      caption={`Monthly (or weekly) Direct revenue by ship date — compare momentum across the period (${periodLabel.toLowerCase()}).`}
      emptyMessage="No Direct revenue in this period to chart."
    />
  );
}