"use client";

import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { SalesOverviewMixSkuTable } from "@/components/sales-overview-mix-sku-table";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { RetailerPresenceTrendPanel } from "@/components/retailer-presence-trend-panel";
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
      description={`Channel revenue, retailer presence, SKU, and product type for ${periodLabel.toLowerCase()}. Channel revenue matches the method cards. Retailers use Direct plus KEHE/DSD/UNFI through.`}
    >
      <div className="@container">
      <div className="grid items-stretch gap-4 @min-[64rem]:grid-cols-2">
        <Panel title="Revenue by channel" action={periodLabel} variant="refined">
          <MultiSeriesTrendChart
            series={trends.channels}
            metric="currency"
            emptyMessage="No method revenue in this period."
          />
        </Panel>
        <RetailerPresenceTrendPanel
          locations={trends.accounts}
          accounts={trends.accountParents}
          periodLocations={trends.periodLocations}
          periodAccounts={trends.periodAccounts}
          periodLabel={periodLabel}
        />
        <MixRevenuePanel
          title="Revenue by SKU"
          periodLabel={periodLabel}
          chartLabel="Revenue by SKU"
          bar={
            <MultiSeriesTrendChart
              series={trends.skus}
              metric="currency"
              emptyMessage="No SKU revenue in this period."
            />
          }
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
        <MixRevenuePanel
          title="Revenue by product type"
          periodLabel={periodLabel}
          chartLabel="Revenue by product type"
          bar={
            <MultiSeriesTrendChart
              series={trends.families}
              metric="currency"
              emptyMessage="No product type revenue in this period."
            />
          }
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