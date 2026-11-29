"use client";

import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { Panel } from "@/components/panel";
import type { SalesTrends } from "@/lib/sources/trend-buckets";

export function SalesOverviewTrends({ trends, periodLabel }: { trends: SalesTrends; periodLabel: string }) {
  return (
    <section aria-label="Trends" className="flex flex-col gap-4">
      <div>
        <h2 className="font-display text-xl text-heading">Trends</h2>
        <p className="mt-1 text-sm text-muted">
          Channel revenue, account counts, SKU, and product type follow Shopify invoice methods for {periodLabel.toLowerCase()},
          the same rules as the method cards. At-risk counts use every retailer channel and are measured at the end of
          each bucket (last order 90 to 150 days earlier).
        </p>
      </div>
      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Revenue by channel" action={periodLabel}>
          <MultiSeriesTrendChart
            series={trends.channels}
            metric="currency"
            emptyMessage="No Shopify method revenue in this period to chart."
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
        />
        <Panel title="Revenue by SKU" action={periodLabel}>
          <MultiSeriesTrendChart
            series={trends.skus}
            metric="currency"
            emptyMessage="No SKU revenue in this period to chart."
          />
        </Panel>
        <Panel title="Revenue by product type" action={periodLabel}>
          <MultiSeriesTrendChart
            series={trends.families}
            metric="currency"
            emptyMessage="No product-type revenue in this period to chart."
          />
        </Panel>
      </div>
      <TrendTrackPanel
        title="At-risk accounts over time"
        periodLabel={periodLabel}
        points={trends.atRisk}
        metric="count"
        valueColumn="At risk"
        caption="Retailers whose latest order on any channel, as of each bucket end, fell between 90 and 150 days earlier."
        emptyMessage="No at-risk history in this period."
      />
    </section>
  );
}
