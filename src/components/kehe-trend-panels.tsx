"use client";

import { CHANNEL_COLORS } from "@/components/analytics";
import { RetailerPresenceTrendPanel } from "@/components/retailer-presence-trend-panel";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import type { RetailerPresenceTrend } from "@/lib/sources/channel-trends";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

export function KeheTrendPanels({
  revenueTrend,
  accountsTrend,
  periodLabel,
}: {
  revenueTrend: TrendPoint[];
  accountsTrend: RetailerPresenceTrend;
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
      <RetailerPresenceTrendPanel
        title="KEHE retailers over time"
        locations={accountsTrend.locations}
        accounts={accountsTrend.accounts}
        periodLocations={accountsTrend.periodLocations}
        periodAccounts={accountsTrend.periodAccounts}
        periodLabel={periodLabel}
        accentColor={CHANNEL_COLORS.kehe}
        captions={{
          locations:
            "Distinct HubSpot store companies with a KEHE through (#K-) order in each bucket. Distributor industries and partner companies are excluded.",
          accounts:
            "Distinct HubSpot parent companies (or standalones) among those KEHE retailers in each bucket.",
        }}
      />
    </div>
  );
}
