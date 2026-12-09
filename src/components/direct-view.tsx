import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { CHANNEL_COLORS } from "@/components/analytics";
import { DirectRevenueTrack } from "@/components/direct-revenue-track";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { Panel } from "@/components/panel";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DirectHero, DirectOverview, DirectRest } from "@/lib/sources/direct-overview";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function DirectView({
  report,
  period,
  section = "all",
}: {
  report: Extract<DirectOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  section?: "all" | "hero" | "rest";
}) {
  if (section === "hero") return <DirectHeroView report={report} period={period} />;
  if (section === "rest") return <DirectRestView report={report} period={period} />;
  return (
    <div className="flex flex-col gap-10">
      <DirectHeroView report={report} period={period} />
      <DirectRestView report={report} period={period} />
    </div>
  );
}

export function DirectHeroView({ report, period }: { report: DirectHero; period: ResolvedPeriod }) {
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
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
          }}
          trend={report.revenueTrend}
          trendEmptyMessage="No Direct revenue in this period."
          metrics={[
            { label: "Total PODs", value: count(report.pods), delta: "Location × SKU", tone: "flat", glyph: "×" },
            { label: "Locations 30d", value: count(report.active30), delta: "As of today", tone: "flat" },
            { label: "Accounts 30d", value: count(report.account30), delta: "Parent company", tone: "flat" },
            { label: "Locations 60d", value: count(report.active60), delta: "As of today", tone: "flat" },
            { label: "Accounts 60d", value: count(report.account60), delta: "Parent company", tone: "flat" },
            { label: "Locations 90d", value: count(report.active90), delta: "As of today", tone: "flat" },
            { label: "Accounts 90d", value: count(report.account90), delta: "Parent company", tone: "flat" },
          ]}
        />
        <CustomerTypeSection lifetime={report.health.lifetime} types={report.health.types} periodLabel={period.label} />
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
      <SalesSection title="Trends" symbol="trends">
        <div className="grid items-stretch gap-4 lg:grid-cols-2">
          <DirectRevenueTrack points={report.revenueTrend} periodLabel={period.label} />
          <TrendTrackPanel
            title="Direct locations over time"
            periodLabel={period.label}
            points={report.accountsTrend}
            metric="count"
            valueColumn="Locations"
            caption="Distinct store locations with a Direct order in each bucket."
            emptyMessage="No Direct locations in this period."
            variant="refined"
            accentColor={CHANNEL_COLORS.direct}
          />
        </div>
      </SalesSection>

      <SalesSection
        title="Top accounts"
        symbol="top-accounts"
        description="By location is each store. By account rolls stores up to the chain parent."
      >
        <AccountLocationLeaders
          locations={report.topAccounts}
          accounts={report.accountLeaders}
          periodLabel={period.label}
          locationName="Location"
          emptyMessage="No Direct wholesale orders in this period."
        />
      </SalesSection>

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

      <SalesSection title="Industry type" symbol="industry">
        <IndustryTypeSection
          panelTitle="Breakdown"
          periodLabel={period.label}
          rows={report.industry}
          countLabel="Accounts"
          emptyMessage="No Direct wholesale orders in this period."
          trend={
            <MultiSeriesTrendChart
              series={report.industryTrend}
              metric="currency"
              emptyMessage="No Direct revenue by industry in this period."
            />
          }
        />
        <Panel title="PODs by product" action={period.label} variant="refined">
          {report.skus.length === 0 ? (
            <Empty />
          ) : (
            <ScrollRegion>
              <SkuTable rows={report.skus} pods />
            </ScrollRegion>
          )}
        </Panel>
      </SalesSection>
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
    <table className="sales-table w-full text-left text-sm">
      <thead>
        <tr>
          <th className="pb-2">Product</th>
          <th className="pb-2">{pods ? "PODs" : "Revenue"}</th>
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
            <td className="tabular">{pods ? count(row.pods) : money(row.revenue)}</td>
            {pods ? <td className="tabular text-muted">{money(row.revenue)}</td> : null}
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