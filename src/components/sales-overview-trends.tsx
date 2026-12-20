"use client";

import type { ReactNode } from "react";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { SalesOverviewMixSkuTable } from "@/components/sales-overview-mix-sku-table";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { ScrollRegion } from "@/components/scroll-region";
import {
  OVERVIEW_CHANNEL_TREND_TIP,
  OVERVIEW_PRODUCT_TYPE_TIP,
  OVERVIEW_SKU_TIP,
} from "@/lib/sales-card-info";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { SalesTrends } from "@/lib/sources/trend-buckets";

export function SalesOverviewTrends({
  trends,
  periodLabel,
  mix,
  besideChannel,
}: {
  trends: SalesTrends;
  periodLabel: string;
  mix: {
    skus: { sku: string; revenue: number }[];
    families: { family: string; revenue: number }[];
    lineRevenue: number;
    orderTotal: number;
  };
  besideChannel: ReactNode;
}) {
  return (
    <SalesSection
      title="Trends"
      symbol="trends"
      description={`Channel revenue, industry type, SKU, and product type for ${periodLabel.toLowerCase()}. Channel revenue matches the method cards.`}
    >
      <div className="@container">
      <div className="grid items-stretch gap-4 @min-[64rem]:grid-cols-2">
        <Panel title="Revenue by channel" action={periodLabel} variant="refined" infoTip={OVERVIEW_CHANNEL_TREND_TIP}>
          <MultiSeriesTrendChart
            series={trends.channels}
            metric="currency"
            emptyMessage="No method revenue in this period."
          />
        </Panel>
        {besideChannel}
        <MixRevenuePanel
          title="Revenue by SKU"
          infoTip={OVERVIEW_SKU_TIP}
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
          infoTip={OVERVIEW_PRODUCT_TYPE_TIP}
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