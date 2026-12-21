import { PodsByFlavorTable, PODS_BY_FLAVOR_TIP } from "@/components/pods-by-flavor-table";
import Link from "next/link";
import { formatFillMoney, formatFillPercent } from "@/components/kehe-fill-section";
import { KeheTrendPanels } from "@/components/kehe-trend-panels";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { podMetrics } from "@/lib/pod-metrics";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { ChannelCustomerTypeTrend } from "@/components/channel-customer-type-trend";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { Panel } from "@/components/panel";
import { channelAccent } from "@/lib/sales-channel-theme";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { SkuRevenueValue } from "@/components/sku-revenue-value";
import { ScrollRegion } from "@/components/scroll-region";
import type { KeheOverview, KeheSalesHero, KeheSalesRest } from "@/lib/sources/kehe-overview";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";
import {
  KEHE_ACCOUNTS_TIP,
  KEHE_FILL_CARD_TIP,
  KEHE_INDUSTRY_TIP,
  KEHE_LEADERS_TIP,
  KEHE_LOCATIONS_TIP,
  KEHE_SALES_TO_TREND_TIP,
  KEHE_PRODUCT_TYPE_TIP,
  KEHE_SKU_TIP,
  KEHE_SKUS_TIP,
  KEHE_THROUGH_TIP,
  KEHE_TOTAL_TIP,
} from "@/lib/sales-card-info";
import { formatMoney as money } from "@/lib/format/money";

export function KeheView({
  report,
  period,
  region,
}: {
  report: Extract<KeheOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  region: RegionKey;
}) {
  return (
    <div className="flex flex-col gap-10">
      <KeheHeroView report={report} period={period} region={region} />
      <KeheRestView report={report} period={period} />
    </div>
  );
}

export function KeheHeroView({
  report,
  period,
  region,
}: {
  report: KeheSalesHero;
  period: ResolvedPeriod;
  region: RegionKey;
}) {
  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="kehe"
        meta={
          <>
            HubSpot sales {when(report.salesSyncedAt)}.{" "}
            <Link href="/sources" className="font-medium text-warm underline">
              Data Sources
            </Link>
            . Total revenue is #B- invoices to KEHE. Sales through is #K- orders. Fill rate and DC stock live on{" "}
            <Link href="/fill-inventory" className="font-medium text-warm underline">
              Fill Rate
            </Link>
            .
            {fileNote(report.latestShip, period.to)}
          </>
        }
        tip={
          <>
            SKU columns use names from the{" "}
            <Link href="/skus" className="font-medium text-warm underline">
              master SKU list
            </Link>{" "}
            when UPC or KEHE codes match. Upload the pricelist on Data Sources if you still see raw codes. Upsell gaps live on{" "}
            <Link href="/leads" className="font-medium text-warm underline">
              New Business
            </Link>
            .
          </>
        }
      />

      <SalesSection
        title="KEHE revenue"
        channel="kehe"
        description="Total revenue is #B- invoices to KEHE Distributors, LLC. Sales through is #K- orders to retailers."
      >
        <SalesChannelKpiSection
          channel="kehe"
          primary={{
            label: "Total revenue",
            value: money(report.revenue),
            amount: report.revenue,
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
            meta: { yoy: priorDelta(report.revenue, report.priorRevenue) },
            infoTip: KEHE_TOTAL_TIP,
          }}
          secondary={{
            label: "Sales through KEHE to retailers",
            value: money(report.throughRevenue),
            amount: report.throughRevenue,
            delta: priorDelta(report.throughRevenue, report.throughPriorRevenue),
            tone: tone(report.throughRevenue, report.throughPriorRevenue),
            meta: { yoy: priorDelta(report.throughRevenue, report.throughPriorRevenue) },
            infoTip: KEHE_THROUGH_TIP,
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No sales-to KEHE revenue in this period."
          throughRetailers={{
            metricLabel: "Locations",
            channel: "KEHE",
            region,
            from: period.from,
            to: period.to,
            periodLabel: period.label,
            count: report.distributorFlow.salesThrough.retailers,
            throughRevenue: report.distributorFlow.salesThrough.revenue,
          }}
          accountList={{
            channel: "KEHE",
            region,
            from: period.from,
            to: period.to,
            count: report.accounts,
          }}
          skuList={{
            channel: "KEHE",
            region,
            from: period.from,
            to: period.to,
            count: report.skusCarried,
          }}
          metrics={[
            { label: "Locations", value: count(report.locations), delta: period.label, tone: "flat", infoTip: KEHE_LOCATIONS_TIP },
            { label: "Accounts", value: count(report.accounts), delta: `Parent companies · ${period.label}`, tone: "flat", infoTip: KEHE_ACCOUNTS_TIP },
            { label: "SKUs carried", value: count(report.skusCarried), delta: "Distinct SKUs shipped", tone: "flat", infoTip: KEHE_SKUS_TIP },
            ...podMetrics(report.pods),
            {
              label: "Fill rate",
              infoTip: KEHE_FILL_CARD_TIP,
              value: formatFillPercent(report.fillRate),
              delta:
                report.dollarsOrdered > 0
                  ? `${formatFillMoney(report.dollarsShipped)} shipped / ${formatFillMoney(report.dollarsOrdered)} ordered`
                  : "No product ordered on these orders",
              tone: "flat",
            },
          ]}
        />
        <CustomerTypeSection
          lifetime={report.health.lifetime}
          types={report.health.types}
          periodLabel={period.label}
          orderingMethod="KEHE"
        />
      </SalesSection>
    </div>
  );
}

export function KeheRestView({ report, period }: { report: KeheSalesRest; period: ResolvedPeriod }) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("kehe");
  return (
    <div className="flex flex-col gap-10">
      <SalesSection title="Trends" symbol="trends">
        <KeheTrendPanels
          revenueTrend={report.revenueTrend}
          accountsTrend={report.accountsTrend}
          periodLabel={period.label}
        />
      </SalesSection>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Sales to KEHE" action={period.label} variant="refined" className="h-full" infoTip={KEHE_SALES_TO_TREND_TIP}>
          <MultiSeriesTrendChart
            series={report.salesToByDc}
            metric="currency"
            emptyMessage="No sales to KEHE in this period."
            hideZeroOnHover
          />
        </Panel>
        <AccountLocationLeaders
          locations={report.topRetailers}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          emptyMessage="No KEHE through revenue in this period."
          locationName="Location"
          showDetail={false}
          tall
          className="h-full"
          infoTip={KEHE_LEADERS_TIP}
        />
      </div>

      <SalesSection title="Mix" symbol="mix">
        <div className="grid gap-4 lg:grid-cols-2">
          <MixRevenuePanel
            title="KEHE Revenue by SKU"
            infoTip={KEHE_SKU_TIP}
            periodLabel={period.label}
            chartLabel="KEHE revenue by SKU"
            slices={mixChartSlices(
              report.skus.map((row) => ({ label: row.sku, revenue: row.revenue })),
              lineTotal,
            )}
          >
            {report.skus.length === 0 ? (
              <EmptySales />
            ) : (
              <ScrollRegion>
                <SkuTable rows={report.skus} />
              </ScrollRegion>
            )}
          </MixRevenuePanel>
          <MixRevenuePanel
            title="KEHE Revenue by Product Type"
            infoTip={KEHE_PRODUCT_TYPE_TIP}
            periodLabel={period.label}
            chartLabel="KEHE revenue by product type"
            slices={mixChartSlices(
              families.map((family) => ({ label: family.family, revenue: family.revenue })),
              lineTotal,
            )}
          >
            {families.every((family) => family.revenue === 0) ? (
              <EmptySales />
            ) : (
              <SalesProductTypeList families={families} total={lineTotal} barClassName={accent.bar} />
            )}
          </MixRevenuePanel>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel variant="refined" title="KEHE PODs by flavor" action={period.label} infoTip={PODS_BY_FLAVOR_TIP}>
            {report.pods.byFlavor.length === 0 ? (
              <EmptySales />
            ) : (
              <ScrollRegion>
                <PodsByFlavorTable pods={report.pods} />
              </ScrollRegion>
            )}
          </Panel>
          <IndustryTypeSection
            panelTitle="KEHE Revenue by Industry Type"
            periodLabel={period.label}
            rows={report.industry}
            countLabel="Locations"
            emptyMessage="No KEHE revenue in this period."
            infoTip={KEHE_INDUSTRY_TIP}
          />
        </div>
      </SalesSection>

      <ChannelCustomerTypeTrend series={report.customerTypes} periodLabel={period.label} method="KEHE" />
    </div>
  );
}

function SkuTable({
  rows,
  pods = false,
}: {
  rows: { sku: string; productName: string; revenue: number; pods: number }[];
  pods?: boolean;
}) {
  return (
    <table className="sales-table w-full text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">Product</th>
          <th className="pb-2">{pods ? "Locations" : "Revenue"}</th>
          {pods ? <th className="pb-2">Revenue</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku}>
            <td className="py-2">
              <span className="font-medium">{row.productName}</span>
              {row.productName !== row.sku ? (
                <span className="mt-0.5 block text-xs text-muted">{row.sku}</span>
              ) : null}
            </td>
            <td className="py-2">{pods ? count(row.pods) : <SkuRevenueValue sku={row.sku} revenue={row.revenue} />}</td>
            {pods ? (
              <td className="py-2 text-muted">
                <SkuRevenueValue sku={row.sku} revenue={row.revenue} />
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EmptySales() {
  return (
    <p className="text-sm text-muted">No KEHE sales through in this period. Sync HubSpot (#K- orders) on Data Sources.</p>
  );
}

function priorDelta(current: number, prior: number | null) {
  if (prior == null) return "All time";
  if (prior === 0) return "No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${money(prior)})`;
}

function tone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function fileNote(latestShip: string | null, periodTo: string | null) {
  if (!latestShip || !periodTo || latestShip >= periodTo) return null;
  const label = new Date(`${latestShip.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  return ` The sales file runs through ${label}, so later dates in this period are empty.`;
}

function when(value: string | null) {
  if (!value) return "not imported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function count(value: number) {
  return value.toLocaleString();
}

