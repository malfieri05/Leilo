import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { CHANNEL_COLORS } from "@/components/analytics";
import { DirectRevenueTrack } from "@/components/direct-revenue-track";
import { MultiSeriesTrendChart } from "@/components/revenue-trend-chart";
import { Panel } from "@/components/panel";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { TrendTrackPanel } from "@/components/trend-track-panel";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DirectOverview } from "@/lib/sources/direct-overview";
import type { ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function DirectView({
  report,
  period,
}: {
  report: Extract<DirectOverview, { state: "ready" }>;
  period: ResolvedPeriod;
}) {
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const unmapped = report.families.find((family) => family.family === "Unmapped")?.revenue ?? 0;
  const lineTotal = families.reduce((sum, family) => sum + family.revenue, 0);
  const accent = channelAccent("direct");

  return (
    <div className="flex flex-col gap-10">
      <SalesChannelSynopsis
        channel="direct"
        meta={
          <>
            HubSpot synced {when(report.hubspotSyncedAt)}.{" "}
            <Link href="/sources" className="font-medium text-[#2f6b4f] underline">
              Data Sources
            </Link>
            . Direct is HubSpot #B- retailer orders. Industry type is the company industry_type.
          </>
        }
        tip={
          <>
            SKU columns use product names from the{" "}
            <Link href="/skus" className="font-medium text-[#2f6b4f] underline">
              master SKU list
            </Link>{" "}
            when codes match.
            {unmapped > 0
              ? ` Unmapped product type is ${money(unmapped)} in this period. Sync HubSpot after line-item scopes so names map to Master SKUs.`
              : " Unmapped lines often need a master SKU match."}{" "}
            Sync HubSpot on Data Sources if the split looks wrong.
          </>
        }
      />

      <SalesSection title="Direct revenue" symbol={accent.symbol} description="HubSpot #B- invoice revenue to retailers.">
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
            { label: "Total PODs", value: count(report.pods), delta: "Account × SKU", tone: "flat", glyph: "×" },
            { label: "Accounts 30d", value: count(report.active30), delta: "As of today", tone: "flat" },
            { label: "Accounts 60d", value: count(report.active60), delta: "As of today", tone: "flat" },
            { label: "Accounts 90d", value: count(report.active90), delta: "As of today", tone: "flat" },
            { label: "Active", value: count(report.health.active), delta: "Last Direct order within 90 days", tone: "flat", glyph: "●" },
            { label: "At risk", value: count(report.health.atRisk), delta: "90 to 150 days", tone: "flat", glyph: "◐" },
            { label: "Past", value: count(report.health.past), delta: "Over 150 days", tone: "flat", glyph: "○" },
          ]}
        />
      </SalesSection>

      <SalesSection title="Trends" symbol="↗">
        <DirectRevenueTrack points={report.revenueTrend} periodLabel={period.label} />
        <div className="mt-4 grid gap-4 xl:grid-cols-2">
          <TrendTrackPanel
            title="Direct accounts over time"
            periodLabel={period.label}
            points={report.accountsTrend}
            metric="count"
            valueColumn="Accounts"
            caption="Distinct retailers with a Direct order in each bucket."
            emptyMessage="No Direct accounts in this period."
            variant="refined"
            accentColor={CHANNEL_COLORS.direct}
          />
          <Panel title="Account health over time" action={period.label} variant="refined">
            <MultiSeriesTrendChart
              series={[
                { id: "active", label: "Active", points: report.healthTrend.active },
                { id: "at-risk", label: "At risk", points: report.healthTrend.atRisk },
                { id: "past", label: "Past", points: report.healthTrend.past },
              ]}
              metric="count"
              emptyMessage="No Direct account history in this period."
            />
            <p className="mt-3 text-xs leading-relaxed text-muted">
              Counts at each bucket end. Active is last Direct order within 90 days. At risk is 90 to 150 days. Past is older.
            </p>
          </Panel>
        </div>
        <Panel title="Revenue by industry type" action={period.label} variant="refined" >
          <MultiSeriesTrendChart
            series={report.industryTrend}
            metric="currency"
            emptyMessage="No Direct revenue by industry in this period."
          />
        </Panel>
      </SalesSection>

      <SalesSection title="Top accounts" symbol="▴">
        <Panel title="Leaders" action={period.label} variant="refined">
          {report.topAccounts.length === 0 ? (
            <Empty />
          ) : (
            <ScrollRegion>
              <table className="sales-table w-full min-w-[760px] text-left text-sm">
                <thead>
                  <tr>
                    <th className="pb-2">Account</th>
                    <th className="pb-2">City, state</th>
                    <th className="pb-2">Revenue</th>
                    <th className="pb-2">SKUs</th>
                    <th className="pb-2">Industry type</th>
                  </tr>
                </thead>
                <tbody>
                  {report.topAccounts.map((account, index) => (
                    <tr key={`${account.name}-${account.city ?? ""}-${account.state ?? ""}-${index}`}>
                      <td className="font-medium text-heading">{account.name}</td>
                      <td className="text-muted">{[account.city, account.state].filter(Boolean).join(", ") || "—"}</td>
                      <td className="tabular text-ink">{money(account.revenue)}</td>
                      <td className="tabular">{count(account.skuCount)}</td>
                      <td className="text-muted">{account.industryType || "Needs a type"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollRegion>
          )}
        </Panel>
      </SalesSection>

      <SalesSection title="Mix" symbol="◫" description="Product and family revenue for the period.">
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

      <SalesSection title="Industry type" symbol="◔">
        <Panel title="Breakdown" action={period.label} variant="refined">
          <IndustryTypeSection
            rows={report.industry}
            countLabel="Accounts"
            emptyMessage="No Direct wholesale orders in this period."
          />
        </Panel>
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