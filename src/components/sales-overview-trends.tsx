"use client";

import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { SalesOverviewMixSkuTable } from "@/components/sales-overview-mix-sku-table";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { ScrollRegion } from "@/components/scroll-region";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { SalesTrends } from "@/lib/sources/trend-buckets";

export function SalesOverviewTrends({
  trends,
  periodLabel,
  mix,
}: {
  trends: SalesTrends;
  periodLabel: string;
  mix: {
    skus: { sku: string; revenue: number }[];
    families: { family: string; revenue: number }[];
    lineRevenue: number;
    orderTotal: number;
  };
}) {
  return (
    <SalesSection
      title="Trends"
      symbol="trends"
      description={`Channel revenue, accounts, SKU, and product type for ${periodLabel.toLowerCase()}, using the same rules as the method cards. Period totals sit under each SKU and product type trend.`}
    >
      <div className="grid items-stretch gap-4 xl:grid-cols-2">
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
          caption="Distinct retailers with a qualifying HubSpot invoice in each bucket."
          emptyMessage="No ordering accounts in this period."
          variant="refined"
        />
        <div className="flex h-full min-w-0 flex-col gap-4">
          <Panel title="Revenue by SKU" action={periodLabel} variant="refined">
            <MultiSeriesTrendChart series={trends.skus} metric="currency" emptyMessage="No SKU revenue in this period." />
          </Panel>
          <MixRevenuePanel
            title="Revenue by SKU"
            periodLabel={periodLabel}
            chartLabel="Revenue by SKU"
            className="min-h-0 flex-1"
            slices={mixChartSlices(
              mix.skus.map((row) => ({ label: row.sku, revenue: row.revenue })),
              mix.lineRevenue,
            )}
          >
            {mix.skus.length === 0 ? (
              <p className="text-sm text-muted">
                {mix.orderTotal > 0 && mix.lineRevenue === 0
                  ? "Orders in this period have no line amounts yet."
                  : "No revenue in this period."}
              </p>
            ) : (
              <ScrollRegion>
                <SalesOverviewMixSkuTable rows={mix.skus} total={mix.lineRevenue} />
              </ScrollRegion>
            )}
          </MixRevenuePanel>
        </div>
        <div className="flex h-full min-w-0 flex-col gap-4">
          <Panel title="Revenue by product type" action={periodLabel} variant="refined">
            <MultiSeriesTrendChart
              series={trends.families}
              metric="currency"
              emptyMessage="No product type revenue in this period."
            />
          </Panel>
          <MixRevenuePanel
            title="Revenue by product type"
            periodLabel={periodLabel}
            chartLabel="Revenue by product type"
            className="min-h-0 flex-1"
            slices={mixChartSlices(
              mix.families.map((family) => ({ label: family.family, revenue: family.revenue })),
              mix.lineRevenue,
            )}
          >
            <SalesProductTypeList
              families={mix.families}
              total={mix.lineRevenue}
              barClassName={channelAccent("all").bar}
            />
          </MixRevenuePanel>
        </div>
      </div>
    </SalesSection>
  );
}