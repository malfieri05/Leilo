import { PodsByFlavorTable, PODS_BY_FLAVOR_TIP } from "@/components/pods-by-flavor-table";
import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { DsdTerritoryPanel, DsdTerritoryPlaceholder } from "@/components/dsd-territory-panel";
import { DsdTrendPanels } from "@/components/dsd-trend-panels";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { ChannelCustomerTypeTrend } from "@/components/channel-customer-type-trend";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { podMetrics } from "@/lib/pod-metrics";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { Panel } from "@/components/panel";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { SkuRevenueValue } from "@/components/sku-revenue-value";
import { ScrollRegion } from "@/components/scroll-region";
import {
  DSD_ACCOUNTS_TIP,
  DSD_CASE_MATH_TIP,
  DSD_INDUSTRY_TIP,
  DSD_INTAKE_TIP,
  DSD_LEADERS_TIP,
  DSD_LOCATIONS_TIP,
  DSD_SALES_TO_TREND_TIP,
  DSD_PRODUCT_TYPE_TIP,
  DSD_SKU_TIP,
  DSD_SKUS_TIP,
  DSD_THROUGH_TIP,
  DSD_TOTAL_TIP,
  DSD_WRITEBACK_TIP,
} from "@/lib/sales-card-info";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DsdTerritoryMapBundle } from "@/lib/dsd-territory-map";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import type { DsdHero, DsdOverview, DsdRest } from "@/lib/sources/dsd-overview";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function DsdView({
  report,
  period,
  region,
  partner,
  territory,
}: {
  report: Extract<DsdOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  region: RegionKey;
  partner: string | null;
  territory: DsdTerritoryMapBundle;
}) {
  return (
    <div className="flex flex-col gap-10">
      <DsdHeroView report={report} period={period} region={region} partner={partner} />
      <DsdTerritoryBlock territory={territory} />
      <DsdRestView report={report} period={period} partner={partner} />
    </div>
  );
}

export function DsdHeroView({
  report,
  period,
  region,
  partner,
}: {
  report: DsdHero;
  period: ResolvedPeriod;
  region: RegionKey;
  partner: string | null;
}) {
  const hasSales = report.revenue > 0;
  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="dsd"
        meta={
          <>
            {hasSales ? "Sales to DSD is #B- invoices in this period." : "No sales-to DSD invoices in this period."}{" "}
            <Link href="/sources" className="font-medium text-hibiscus underline">
              Sync HubSpot on Data Sources
            </Link>
            . Sales through is #DSD- orders. Partner comes from the order DSD partner property, then the company DSD Partner.
          </>
        }
      />

      <SalesSection
        title="DSD revenue"
        channel="dsd"
        description="Total revenue is #B- invoices to Regional, Independent, or Smoke Shop Cash and Carry/Distributor companies. Sales through is #DSD- orders to retailers."
      >
        <SalesChannelKpiSection
          channel="dsd"
          primary={{
            label: "Total revenue",
            value: money(report.revenue),
            amount: report.revenue,
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
            meta: { yoy: priorDelta(report.revenue, report.priorRevenue) },
            infoTip: DSD_TOTAL_TIP,
          }}
          secondary={{
            label: "Sales through DSD to retailers",
            value: money(report.throughRevenue),
            amount: report.throughRevenue,
            delta: priorDelta(report.throughRevenue, report.throughPriorRevenue),
            tone: tone(report.throughRevenue, report.throughPriorRevenue),
            meta: { yoy: priorDelta(report.throughRevenue, report.throughPriorRevenue) },
            infoTip: DSD_THROUGH_TIP,
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No sales-to DSD revenue in this period."
          throughRetailers={{
            metricLabel: "Locations",
            channel: "DSD",
            region,
            from: period.from,
            to: period.to,
            periodLabel: period.label,
            partner,
            count: report.distributorFlow.salesThrough.retailers,
            throughRevenue: report.distributorFlow.salesThrough.revenue,
          }}
          accountList={{
            channel: "DSD",
            region,
            from: period.from,
            to: period.to,
            partner,
            count: report.accounts,
          }}
          skuList={{
            channel: "DSD",
            region,
            from: period.from,
            to: period.to,
            partner,
            count: report.skusCarried,
          }}
          metrics={[
            {
              label: "Locations",
              value: count(report.locations),
              delta: `Stores through DSD · ${period.label}`,
              tone: "flat",
              infoTip: DSD_LOCATIONS_TIP,
            },
            {
              label: "Accounts",
              value: count(report.accounts),
              delta: `Parent companies · ${period.label}`,
              tone: "flat",
              infoTip: DSD_ACCOUNTS_TIP,
            },
            { label: "SKUs carried", value: count(report.skusCarried), delta: "Distinct SKUs shipped", tone: "flat", infoTip: DSD_SKUS_TIP },
            ...podMetrics(report.pods),
          ]}
        />
        <CustomerTypeSection
          lifetime={report.health.lifetime}
          types={report.health.types}
          periodLabel={period.label}
          orderingMethod="DSD"
        />
      </SalesSection>
    </div>
  );
}

export function DsdTerritoryBlock({ territory }: { territory: DsdTerritoryMapBundle }) {
  if (territory.state === "ready") return <DsdTerritoryPanel territory={territory} />;
  if (territory.state === "error") return <DsdTerritoryPlaceholder state="error" message={territory.message} />;
  return <DsdTerritoryPlaceholder state="no-database" />;
}

export function DsdRestView({
  report,
  period,
  partner,
}: {
  report: DsdRest;
  period: ResolvedPeriod;
  partner: string | null;
}) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("dsd");
  return (
    <div className="flex flex-col gap-10">
      <SalesSection title="Trends" symbol="trends">
        <DsdTrendPanels revenueTrend={report.revenueTrend} accountsTrend={report.accountsTrend} periodLabel={period.label} />
      </SalesSection>

      <Panel
        title="Sales to DSD partners"
        action={partner ? "One partner" : period.label}
        variant="refined"
        infoTip={DSD_SALES_TO_TREND_TIP}
      >
        <MultiSeriesTrendChart
          series={report.salesToByPartner}
          metric="currency"
          emptyMessage="No sales to DSD partners in this period."
          axisCeiling="tight"
          hideZeroOnHover
        />
      </Panel>

      <SalesSection title="Mix" symbol="mix">
        <div className="grid gap-4 lg:grid-cols-2">
          <MixRevenuePanel
            title="By SKU"
            infoTip={DSD_SKU_TIP}
            periodLabel={period.label}
            chartLabel="DSD revenue by SKU"
            slices={mixChartSlices(
              report.skus.map((row) => ({ label: row.sku, revenue: row.revenue })),
              lineTotal,
            )}
          >
            {report.skus.length === 0 ? (
              <Empty />
            ) : (
              <ScrollRegion>
                <SkuTable rows={report.skus} pods />
              </ScrollRegion>
            )}
          </MixRevenuePanel>
          <MixRevenuePanel
            title="By product type"
            infoTip={DSD_PRODUCT_TYPE_TIP}
            periodLabel={period.label}
            chartLabel="DSD revenue by product type"
            slices={mixChartSlices(
              families.map((family) => ({ label: family.family, revenue: family.revenue })),
              lineTotal,
            )}
          >
            {families.every((family) => family.revenue === 0) ? (
              <Empty />
            ) : (
              <SalesProductTypeList families={families} total={lineTotal} barClassName={accent.bar} />
            )}
          </MixRevenuePanel>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="PODs by flavor" action={period.label} variant="refined" infoTip={PODS_BY_FLAVOR_TIP}>
            {report.pods.byFlavor.length === 0 ? (
              <Empty />
            ) : (
              <ScrollRegion>
                <PodsByFlavorTable pods={report.pods} />
              </ScrollRegion>
            )}
          </Panel>
          <IndustryTypeSection
            panelTitle="Revenue by Industry Type"
            periodLabel={period.label}
            rows={report.industry}
            countLabel="Locations"
            emptyMessage="No DSD revenue in this period."
            infoTip={DSD_INDUSTRY_TIP}
          />
        </div>
      </SalesSection>

      <SalesSection
        title="Top accounts"
        symbol="top-accounts"
        description="Locations are each store. Accounts roll stores up to the HubSpot parent."
      >
        <AccountLocationLeaders
          locations={report.topRetailers}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          emptyMessage="No DSD through revenue in this period."
          locationName="Location"
          infoTip={DSD_LEADERS_TIP}
        />
      </SalesSection>

      <ChannelCustomerTypeTrend series={report.customerTypes} periodLabel={period.label} method="DSD" />

      <SalesSection title="Intake" symbol="intake" description="How each partner file arrives.">
        <Panel title="Partner intake" action="Data Sources" variant="refined" infoTip={DSD_INTAKE_TIP}>
          <ScrollRegion tall>
            <table className="sales-table w-full min-w-[640px] text-center text-sm">
              <thead>
                <tr>
                  <th className="pb-2">Partner</th>
                  <th className="pb-2">Intake</th>
                  <th className="pb-2">Note</th>
                </tr>
              </thead>
              <tbody>
                {DSD_PARTNERS.map((item) => (
                  <tr key={item.slug}>
                    <td className="font-medium text-heading">{item.label}</td>
                    <td>{item.intake}</td>
                    <td className="text-muted">{item.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollRegion>
        </Panel>
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <Panel title="HubSpot write back" action="Planned" variant="refined" infoTip={DSD_WRITEBACK_TIP}>
            <p className="text-sm leading-relaxed text-muted">
              Uploads stay in ARK for now. A later step will push retailer name, address, industry type, and order date,
              SKUs, and revenue into HubSpot.
            </p>
          </Panel>
          <Panel title="Case math" action="Unit files" variant="refined" infoTip={DSD_CASE_MATH_TIP}>
            <ul className="space-y-2 text-sm text-ink">
              <li>Can · $2.99</li>
              <li>Stick · $1.50</li>
              <li>Single can case · 12 cans</li>
              <li>4 pack case · 24 cans</li>
            </ul>
          </Panel>
        </div>
      </SalesSection>
    </div>
  );
}

function SkuTable({ rows, pods = false }: { rows: { sku: string; revenue: number; pods: number }[]; pods?: boolean }) {
  return (
    <table className="sales-table w-full text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">SKU</th>
          <th className="pb-2">{pods ? "Locations" : "Revenue"}</th>
          {pods ? <th className="pb-2">Revenue</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku}>
            <td className="font-medium text-heading">{row.sku}</td>
            <td className="tabular">{pods ? count(row.pods) : <SkuRevenueValue sku={row.sku} revenue={row.revenue} />}</td>
            {pods ? (
              <td className="tabular text-muted">
                <SkuRevenueValue sku={row.sku} revenue={row.revenue} />
              </td>
            ) : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Empty() {
  return <p className="text-sm text-muted">No DSD sales through in this period.</p>;
}

function priorDelta(current: number, prior: number | null) {
  if (prior == null) return "All time";
  if (prior === 0) return "No prior year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${money(prior)})`;
}

function tone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function count(value: number) {
  return value.toLocaleString();
}