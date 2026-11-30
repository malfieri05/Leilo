"use client";

import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import type { SalesTrends } from "@/lib/sources/trend-buckets";

export function SalesOverviewTrends({ trends, periodLabel }: { trends: SalesTrends; periodLabel: string }) {
  return (
    <SalesSection
      title="Trends"
      symbol="↗"
      description={`Channel revenue, accounts, SKU, and product type for ${periodLabel.toLowerCase()}, using the same rules as the method cards. At-risk counts use every retailer channel and are measured at each bucket end.`}
    >
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Revenue by channel" action={periodLabel} variant="refined">
          <MultiSeriesTrendChart
            series={trends.channels}
            metric="currency"
            emptyMessage="No method revenue in this period."
          />
        </Panel>
        <TrendTrackPanel
          title="Total accounts over time"
          periodLabel={periodLabel}
          points={trends.accounts}
          metric="count"
          valueColumn="Accounts"
          caption="Distinct retailers with a qualifying Shopify invoice in each bucket."
          emptyMessage="No ordering accounts in this period."
          variant="refined"
        />
        <Panel title="Revenue by SKU" action={periodLabel} variant="refined">
          <MultiSeriesTrendChart series={trends.skus} metric="currency" emptyMessage="No SKU revenue in this period." />
        </Panel>
        <Panel title="Revenue by product type" action={periodLabel} variant="refined">
          <MultiSeriesTrendChart
            series={trends.families}
            metric="currency"
            emptyMessage="No product type revenue in this period."
          />
        </Panel>
      </div>
      <TrendTrackPanel
        title="At-risk accounts over time"
        periodLabel={periodLabel}
        points={trends.atRisk}
        metric="count"
        valueColumn="At risk"
        caption="Retailers whose latest order on any channel, as of each bucket end, was 90 to 150 days earlier."
        emptyMessage="No at-risk history in this period."
        variant="refined"
      />
    </SalesSection>
  );
}