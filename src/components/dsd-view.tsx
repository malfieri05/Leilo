import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { DsdTerritoryPanel, DsdTerritoryPlaceholder } from "@/components/dsd-territory-panel";
import { DsdTrendPanels } from "@/components/dsd-trend-panels";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { SalesChannelSynopsis } from "@/components/sales-channel-synopsis";
import { mixChartSlices } from "@/components/industry-chart-slices";
import { MixRevenuePanel } from "@/components/mix-revenue-panel";
import { SalesProductTypeList } from "@/components/sales-product-type-list";
import { SalesSection } from "@/components/sales-section";
import { Panel } from "@/components/panel";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import { IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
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
            delta: priorDelta(report.revenue, report.priorRevenue),
            tone: tone(report.revenue, report.priorRevenue),
            meta: { yoy: priorDelta(report.revenue, report.priorRevenue) },
          }}
          secondary={{
            label: "Sales through DSD to retailers",
            value: money(report.throughRevenue),
            delta: priorDelta(report.throughRevenue, report.throughPriorRevenue),
            tone: tone(report.throughRevenue, report.throughPriorRevenue),
            meta: { yoy: priorDelta(report.throughRevenue, report.throughPriorRevenue) },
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
            },
            {
              label: "Accounts",
              value: count(report.accounts),
              delta: `Parent companies · ${period.label}`,
              tone: "flat",
            },
            { label: "SKUs carried", value: count(report.skusCarried), delta: "Distinct SKUs shipped", tone: "flat" },
            { label: "Total PODs", value: count(report.pods), delta: "Retailer × SKU", tone: "flat", glyph: "×" },
          ]}
        />
        <CustomerTypeSection lifetime={report.health.lifetime} types={report.health.types} periodLabel={period.label} />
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
        />
      </SalesSection>

      <SalesSection
        title="By distributor"
        symbol="distributors"
        description="Revenue against the same period last year, and customers in each type."
      >
        <Panel title="Partners" action={partner ? "One partner" : period.label} variant="refined">
          {report.distributors.length === 0 ? (
            <p className="text-sm text-muted">No through revenue in this period.</p>
          ) : (
            <ScrollRegion>
              <ul className="divide-y divide-line/80 text-sm">
                {report.distributors.map((row) => (
                  <li key={row.slug} className="py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="font-medium text-heading">{row.label}</span>
                      <span className="text-right text-muted">
                        {money(row.revenue)}
                        <span className="block text-xs">{priorDelta(row.revenue, row.priorRevenue)}</span>
                        {row.syncedAt ? <span className="block text-xs">file {when(row.syncedAt)}</span> : null}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted">
                      {row.types.map((type) => (
                        <span key={type.type} className="mr-3 inline-block">
                          {type.type} {type.count.toLocaleString()}
                          {typeShift(type.count, type.priorCount)}
                        </span>
                      ))}
                    </p>
                  </li>
                ))}
              </ul>
            </ScrollRegion>
          )}
        </Panel>
      </SalesSection>

      <SalesSection title="Mix" symbol="mix">
        <div className="grid gap-4 lg:grid-cols-2">
          <MixRevenuePanel
            title="By SKU"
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
        <Panel title="PODs by SKU" action={period.label} variant="refined">
          {report.skus.length === 0 ? (
            <Empty />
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
          emptyMessage="No DSD revenue in this period."
        />
      </SalesSection>

      <SalesSection title="Intake" symbol="intake" description="How each partner file arrives.">
        <Panel title="Partner intake" action="Data Sources" variant="refined">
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
          <Panel title="HubSpot write back" action="Planned" variant="refined">
            <p className="text-sm leading-relaxed text-muted">
              Uploads stay in ARK for now. A later step will push retailer name, address, industry type, and order date,
              SKUs, and revenue into HubSpot.
            </p>
          </Panel>
          <Panel title="Case math" action="Unit files" variant="refined">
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

function Empty() {
  return <p className="text-sm text-muted">No DSD sales through in this period.</p>;
}

function typeShift(current: number, prior: number | null) {
  if (prior == null || prior === current) return "";
  const delta = current - prior;
  const sign = delta > 0 ? "+" : "";
  return ` (${sign}${delta})`;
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
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function count(value: number) {
  return value.toLocaleString();
}