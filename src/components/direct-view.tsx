import { PodsByFlavorTable, PODS_BY_FLAVOR_TIP } from "@/components/pods-by-flavor-table";
import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { CHANNEL_COLORS } from "@/components/analytics";
import { ChannelCustomerTypeTrend } from "@/components/channel-customer-type-trend";
import { Panel } from "@/components/panel";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { RetailerPresenceTrendPanel } from "@/components/retailer-presence-trend-panel";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { DirectActivityGrid } from "@/components/direct-activity-grid";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { SkuRevenueValue } from "@/components/sku-revenue-value";
import { ScrollRegion } from "@/components/scroll-region";
import {
  DIRECT_INDUSTRY_TIP,
  DIRECT_LEADERS_TIP,
  DIRECT_PRODUCT_TYPE_TIP,
  DIRECT_RETAILERS_TIP,
  DIRECT_SKU_TIP,
  DIRECT_TOTAL_TIP,
} from "@/lib/sales-card-info";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DirectHero, DirectOverview, DirectRest } from "@/lib/sources/direct-overview";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function DirectView({
  report,
  period,
  region,
  today,
  section = "all",
}: {
  report: Extract<DirectOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  region: RegionKey;
  today: string;
  section?: "all" | "hero" | "rest";
}) {
  if (section === "hero") return <DirectHeroView report={report} period={period} region={region} today={today} />;
  if (section === "rest") return <DirectRestView report={report} period={period} />;
  return (
    <div className="flex flex-col gap-10">
      <DirectHeroView report={report} period={period} region={region} today={today} />
      <DirectRestView report={report} period={period} />
    </div>
  );
}

export function DirectHeroView({
  report,
  period,
  region,
  today,
}: {
  report: DirectHero;
  period: ResolvedPeriod;
  region: RegionKey;
  today: string;
}) {
  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="direct"
        meta={
          <>
            HubSpot synced {when(report.hubspotSyncedAt)}.{" "}
            <Link href="/sources" className="font-medium text-up underline">
              Data Sources
            </Link>
            . Direct is HubSpot #B- and Rep Rally retailer orders. Industry type is the company industry_type.
          </>
        }
        tip={
          <>
            SKU columns use product names from the{" "}
            <Link href="/skus" className="font-medium text-up underline">
              master SKU list
            </Link>{" "}
            when codes match. Unmapped lines often need a master SKU match. Sync HubSpot on Data Sources if the split
            looks wrong.
          </>
        }
      />

      <SalesSection
        title="Direct revenue"
        channel="direct"
        description="HubSpot #B- and Rep Rally invoices to retailers. Excludes sales to KEHE, UNFI, and DSD distributors. Those #B- invoices stay on Sales Overview."
      >
        <SalesChannelKpiSection
          channel="direct"
          primary={{
            label: "Total revenue",
            value: money(report.revenue),
            amount: report.revenue,
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
            meta: { yoy: priorDelta(report.revenue, report.priorRevenue) },
            infoTip: DIRECT_TOTAL_TIP,
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No Direct revenue in this period."
          metrics={[]}
          metricsGrid={
            <DirectActivityGrid
              region={region}
              today={today}
              pods={report.pods}
              active30={report.active30}
              active60={report.active60}
              active90={report.active90}
              account30={report.account30}
              account60={report.account60}
              account90={report.account90}
            />
          }
        />
        <CustomerTypeSection
          lifetime={report.health.lifetime}
          types={report.health.types}
          periodLabel={period.label}
          orderingMethod="Direct"
        />
      </SalesSection>
    </div>
  );
}

export function DirectRestView({ report, period }: { report: DirectRest; period: ResolvedPeriod }) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const unmapped = report.families.find((family) => family.family === "Unmapped")?.revenue ?? 0;
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("direct");
  return (
    <div className="flex flex-col gap-10">
      <SalesSection
        title="Mix"
        symbol="mix"
        description={
          unmapped > 0
            ? `Product and family revenue for the period. Unmapped product type is ${money(unmapped)}. Sync HubSpot after line-item scopes so names map to Master SKUs.`
            : "Product and family revenue for the period."
        }
      >
        <div className="grid gap-4 lg:grid-cols-2">
          <MixRevenuePanel
            title="By product"
            infoTip={DIRECT_SKU_TIP}
            periodLabel={period.label}
            chartLabel="Direct revenue by product"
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
            infoTip={DIRECT_PRODUCT_TYPE_TIP}
            periodLabel={period.label}
            chartLabel="Direct revenue by product type"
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
      </SalesSection>

      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <RetailerPresenceTrendPanel
          title="Direct retailers over time"
          infoTip={DIRECT_RETAILERS_TIP}
          locations={report.accountsTrend.locations}
          accounts={report.accountsTrend.accounts}
          periodLocations={report.accountsTrend.periodLocations}
          periodAccounts={report.accountsTrend.periodAccounts}
          periodLabel={period.label}
          accentColor={CHANNEL_COLORS.direct}
          captions={{
            locations: "",
            accounts:
              "Distinct HubSpot parent companies (or standalones) among those Direct retailers in each bucket.",
          }}
        />
        <IndustryTypeSection
          panelTitle="Revenue by Industry Type"
          periodLabel={period.label}
          rows={report.industry}
          countLabel="Locations"
          emptyMessage="No Direct wholesale orders in this period."
          infoTip={DIRECT_INDUSTRY_TIP}
          maxSlices={13}
        />
      </div>

      <SalesSection
        title="Top accounts"
        symbol="top-accounts"
        description="Locations are each store. Accounts roll stores up to the HubSpot parent."
      >
        <AccountLocationLeaders
          locations={report.topAccounts}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          locationName="Location"
          emptyMessage="No Direct wholesale orders in this period."
          infoTip={DIRECT_LEADERS_TIP}
        />
      </SalesSection>

      <ChannelCustomerTypeTrend series={report.customerTypes} periodLabel={period.label} method="Direct" />

      <Panel title="PODs by flavor" action={period.label} variant="refined" infoTip={PODS_BY_FLAVOR_TIP}>
        {report.pods.byFlavor.length === 0 ? (
          <Empty />
        ) : (
          <ScrollRegion>
            <PodsByFlavorTable pods={report.pods} />
          </ScrollRegion>
        )}
      </Panel>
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
            <td>
              <span className="font-medium text-heading">{row.productName}</span>
              {row.productName !== row.sku ? (
                <span className="mt-0.5 block text-xs text-muted">{row.sku}</span>
              ) : null}
            </td>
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
  return <p className="text-sm text-muted">No Direct wholesale orders in this period.</p>;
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

function when(value: string | null) {
  if (!value) return "not yet";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function count(value: number) {
  return value.toLocaleString();
}