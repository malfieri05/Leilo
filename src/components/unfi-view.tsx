import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { CHANNEL_COLORS, ChartEmpty } from "@/components/analytics";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { RetailerPresenceTrendPanel } from "@/components/retailer-presence-trend-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { Panel } from "@/components/panel";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { UnfiHero, UnfiOverview, UnfiRest } from "@/lib/sources/unfi-overview";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function UnfiView({
  report,
  period,
  region,
}: {
  report: Extract<UnfiOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  region: RegionKey;
}) {
  return (
    <div className="flex flex-col gap-10">
      <UnfiHeroView report={report} period={period} region={region} />
      <UnfiRestView report={report} period={period} />
    </div>
  );
}

export function UnfiHeroView({
  report,
  period,
  region,
}: {
  report: UnfiHero;
  period: ResolvedPeriod;
  region: RegionKey;
}) {
  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="unfi"
        meta={
          <>
            HubSpot sales {when(report.salesSyncedAt)}.{" "}
            <Link href="/sources" className="font-medium text-slate underline">
              Sync HubSpot on Data Sources
            </Link>
            . UNFI through is HubSpot #U- orders.
            {fileNote(report.latestShip, period.to)}
          </>
        }
      />

      <SalesSection
        title="UNFI revenue"
        channel="unfi"
        description="HubSpot #U- sales through to retailers. Not counted in Sales Overview topline."
      >
        <SalesChannelKpiSection
          channel="unfi"
          primary={{
            label: "Total revenue",
            value: money(report.revenue),
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
            meta: { yoy: priorDelta(report.revenue, report.priorRevenue) },
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No UNFI through revenue in this period."
          throughRetailers={{
            metricLabel: "Locations",
            channel: "UNFI",
            region,
            from: period.from,
            to: period.to,
            periodLabel: period.label,
            count: report.distributorFlow.salesThrough.retailers,
            throughRevenue: report.distributorFlow.salesThrough.revenue,
          }}
          accountList={{
            channel: "UNFI",
            region,
            from: period.from,
            to: period.to,
            count: report.accounts,
          }}
          skuList={{
            channel: "UNFI",
            region,
            from: period.from,
            to: period.to,
            count: report.skusCarried,
          }}
          metrics={[
            { label: "Locations", value: count(report.locations), delta: period.label, tone: "flat" },
            { label: "Accounts", value: count(report.accounts), delta: `Parent companies · ${period.label}`, tone: "flat" },
            { label: "SKUs carried", value: count(report.skusCarried), delta: "Distinct SKUs shipped", tone: "flat" },
            { label: "Total PODs", value: count(report.pods), delta: "Retailer × SKU", tone: "flat", glyph: "×" },
          ]}
        />
        <CustomerTypeSection lifetime={report.health.lifetime} types={report.health.types} periodLabel={period.label} />
      </SalesSection>
    </div>
  );
}

export function UnfiRestView({ report, period }: { report: UnfiRest; period: ResolvedPeriod }) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("unfi");
  return (
    <div className="flex flex-col gap-10">
      <SalesSection title="Trends" symbol="trends">
        <RetailerPresenceTrendPanel
          title="UNFI retailers over time"
          locations={report.accountsTrend.locations}
          accounts={report.accountsTrend.accounts}
          periodLocations={report.accountsTrend.periodLocations}
          periodAccounts={report.accountsTrend.periodAccounts}
          periodLabel={period.label}
          accentColor={CHANNEL_COLORS.unfi}
          captions={{
            locations:
              "Distinct HubSpot store companies with a UNFI through (#U-) order in each bucket. Distributor industries and partner companies are excluded.",
            accounts:
              "Distinct HubSpot parent companies (or standalones) among those UNFI retailers in each bucket.",
          }}
        />
      </SalesSection>

      <SalesSection title="Mix" symbol="mix">
        <div className="grid gap-4 lg:grid-cols-2">
          <MixRevenuePanel
            title="By SKU"
            periodLabel={period.label}
            chartLabel="UNFI revenue by SKU"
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
            title="By product type"
            periodLabel={period.label}
            chartLabel="UNFI revenue by product type"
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
        <Panel title="PODs by SKU" action={period.label} variant="refined">
          {report.skus.length === 0 ? (
            <EmptySales />
          ) : (
            <ScrollRegion>
              <SkuTable rows={report.skus} pods />
            </ScrollRegion>
          )}
        </Panel>
      </SalesSection>

      <SalesSection title="Industry type" symbol="industry">
        <IndustryTypeSection
          panelTitle="Revenue by Industry Type"
          periodLabel={period.label}
          rows={report.industry}
          countLabel="Accounts"
          emptyMessage="No UNFI revenue in this period."
        />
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
          <th className="pb-2">{pods ? "PODs" : "Revenue"}</th>
          {pods ? <th className="pb-2">Revenue</th> : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.sku}>
            <td className="font-medium text-heading">{row.sku}</td>
            <td className="tabular">{pods ? count(row.pods) : money(row.revenue)}</td>
            {pods ? <td className="tabular text-muted">{money(row.revenue)}</td> : null}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function EmptySales() {
  return (
    <ChartEmpty
      message="No UNFI sales through in this period."
      hint="#U- orders are not in HubSpot yet. The tab stays ready for the same mix and industry layout as KEHE."
      showSourcesLink
    />
  );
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

function fileNote(latestShip: string | null, periodTo: string | null) {
  if (!latestShip || !periodTo || latestShip >= periodTo) return null;
  const label = new Date(`${latestShip.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  return ` The file ends ${label}, so later dates in this period have no rows.`;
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