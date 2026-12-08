import Link from "next/link";
import { SalesLink } from "@/components/sales-filters";
import { formatMoney as money } from "@/lib/format/money";
import { CustomerTypeCounts } from "@/components/customer-type-counts";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { RetentionReorderTable } from "@/components/retention-reorder-table";
import { RetentionWinBack } from "@/components/retention-winback";
import { SalesContentAside } from "@/components/sales-content-aside";
import { SalesInset, SalesSection } from "@/components/sales-section";
import { channelAccent } from "@/lib/sales-channel-theme";
import { IndustryMonthlyTable, IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { TieredDirectPanel } from "@/components/sales-tier-bands";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { SalesOverviewTrends } from "@/components/sales-overview-trends";
import type { AccountName, IndustryRow, MethodCard, SalesOverview } from "@/lib/sources/sales-overview";
import {
  cohortTitle,
  formatShortSpan,
  type CohortId,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import { sumTrendSeries } from "@/lib/sources/trend-buckets";

export function SalesOverviewView({
  query,
  period,
  report,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  report: Extract<SalesOverview, { state: "ready" }>;
}) {
  const orderCount = report.methods.reduce((sum, method) => sum + method.orders, 0);
  const families = report.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  const contentChrome = channelAccent("all").contentChrome;
  return (
    <div className="flex flex-col gap-10">
      <section aria-label="Revenue" className="flex flex-col gap-4">
        <SalesChannelKpiSection
          channel="all"
          layout="revenue-tree"
          query={query}
          period={period}
          sectionTitle="Revenue"
          trend={sumTrendSeries(report.trends.channels)}
          trendEmptyMessage="No method revenue in this period."
          primary={{
            label: "Total revenue",
            value: money(report.total),
            delta: totalDelta(report.total, report.priorTotal, orderCount, period),
            tone: tone(report.total, report.priorTotal),
          }}
          metrics={report.methods.map((method) => ({
            label: method.label,
            value: money(method.revenue),
            delta: methodDelta(method),
            tone: method.status === "ready" ? tone(method.revenue, method.priorRevenue) : ("flat" as const),
            share: method.share,
          }))}
        />

        {report.distributorNote || report.unclassifiedOrders > 0 || report.enrichment?.shopifyAccounts ? (
          <SalesContentAside>
            {report.distributorNote ? <p>{report.distributorNote}</p> : null}
            {report.unclassifiedOrders > 0 ? (
              <p className={report.distributorNote ? "mt-2" : ""}>
                {report.unclassifiedOrders.toLocaleString()} orders ({money(report.unclassifiedRevenue)}) sit outside
                these method totals. Sync HubSpot on Data Sources if classification rules changed.
              </p>
            ) : null}
            {report.enrichment && report.enrichment.shopifyAccounts > 0 ? (
              <p className={report.distributorNote || report.unclassifiedOrders > 0 ? "mt-2" : ""}>
                {report.enrichment.shopifyAccounts.toLocaleString()} HubSpot companies in view.{" "}
                {report.enrichment.withIndustry.toLocaleString()} have industry_type.{" "}
                {report.enrichment.needsType.toLocaleString()} still need industry type.{" "}
                <Link href="/accounts?filter=needs-type" className="font-medium text-heading underline">
                  Review accounts
                </Link>
              </p>
            ) : null}
          </SalesContentAside>
        ) : null}
      </section>

      <SalesOverviewTrends
        trends={report.trends}
        periodLabel={period.label}
        mix={{
          skus: report.skus,
          families,
          lineRevenue: report.lineRevenue,
          orderTotal: report.total,
        }}
      />

      <SalesSection
        id="accounts"
        title="Accounts"
        symbol="accounts"
        description="Total is Key, New, Mature, and At Risk as of the period end, versus last year. Other counts are customer type today (HubSpot company Type). Distributor partner names stay out."
      >
        <SalesInset contentChrome={contentChrome}>
          <p className="mb-4 text-xs font-medium uppercase tracking-[0.12em] text-muted">Health snapshot</p>
          <CustomerTypeCounts
            leading={
              <CohortCard
                query={query}
                id="lifetime"
                value={count(report.health.lifetime)}
                delta="Ever ordered"
                glyph="∞"
                compact
              />
            }
            types={report.health.types}
          />
        </SalesInset>

        <div className="mt-4">
          <RetentionWinBack
            winBackCount={report.retention.winBackCount}
            buyerCount={report.retention.buyerCount}
            breakout={report.retention.breakout}
            retailers={report.retention.retailers}
            contentChrome={contentChrome}
          />
        </div>

        <SalesInset className="mt-4" contentChrome={contentChrome}>
          <RetentionReorderTable years={report.retention.reorderYears} defaultYear={report.retention.defaultYear} />
        </SalesInset>

        {query.cohort && report.cohort ? (
          <Panel
            title={cohortTitle(query.cohort)}
            action={`${report.cohort.total.toLocaleString()} accounts`}
            variant="refined"
          >
            <ScrollRegion>
              <AccountList names={report.cohort.names} total={report.cohort.total} />
            </ScrollRegion>
          </Panel>
        ) : null}
      </SalesSection>

      <SalesSection
        title="Tiered Direct"
        symbol="tiers"
        description="Which accounts and which stores sit in each percentile of Direct revenue. Accounts roll stores to the HubSpot parent. Locations are the company on the order."
      >
        <Panel title="Bands" action={period.label} variant="refined">
          <TieredDirectPanel
            query={query}
            accounts={report.tierAccounts}
            locations={report.tierLocations}
            periodLabel={period.label}
          />
        </Panel>
      </SalesSection>

      <SalesSection title="Industry type" symbol="industry" description="Retailer revenue and account count by HubSpot industry type.">
        <Panel title="Breakdown" action={period.label} variant="refined">
          <IndustryTypeSection
            rows={report.industry}
            countLabel="Accounts"
            emptyMessage="No accounts in this view."
            renderTypeExtras={(row) => industryTypeExtras(row as IndustryRow)}
          />
        </Panel>
      </SalesSection>

      <SalesSection
        title="Monthly revenue by industry"
        symbol="industry"
        description="Average of what one location spent in each month it ordered. A store that bought $900 across three months counts as $300."
      >
        <Panel title="Per location" action={period.label} variant="refined">
          <IndustryMonthlyTable rows={report.industryMonthly} />
        </Panel>
      </SalesSection>
    </div>
  );
}

function CohortCard({
  query,
  id,
  value,
  delta,
  glyph,
  compact = false,
}: {
  query: SalesQuery;
  id: CohortId;
  value: string;
  delta: string;
  glyph?: string;
  compact?: boolean;
}) {
  const open = query.cohort === id;
  return (
    <SalesLink
      query={query}
      patch={{ cohort: open ? null : id }}
      hash={open ? "" : "#accounts"}
      ariaCurrent={open ? "true" : undefined}
      className={`block h-full rounded-xl transition-shadow duration-200 ${open ? "ring-2 ring-purple ring-offset-2 ring-offset-cream" : ""}`}
    >
      <KpiCard
        label={cohortTitle(id)}
        value={value}
        delta={delta}
        tone="flat"
        flat
        glyph={glyph}
        accent="all"
        variant={compact ? "compact" : "default"}
      />
    </SalesLink>
  );
}

function industryTypeExtras(row: IndustryRow) {
  if (row.blankTotal <= 0) return null;
  return (
    <div className="mt-2 font-normal">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Accounts missing a type ({row.blankTotal.toLocaleString()})
      </p>
      <ScrollRegion compact className="mt-1">
        <AccountList names={row.blankNames} total={row.blankTotal} />
      </ScrollRegion>
    </div>
  );
}

function AccountList({ names, total }: { names: AccountName[]; total: number }) {
  if (names.length === 0) return <p className="text-sm text-muted">No accounts in this group.</p>;
  return (
    <>
      <ul className="divide-y divide-line/80">
        {names.map((account) => (
          <li key={account.id} className="flex flex-wrap items-center gap-2 py-2.5 text-sm">
            <span className="font-medium text-heading">{account.name}</span>
            {account.accountStatus ? <AccountStatusBadge status={account.accountStatus} /> : null}
          </li>
        ))}
      </ul>
      {total > names.length ? (
        <p className="mt-2 text-sm text-muted">
          Showing {names.length.toLocaleString()} of {total.toLocaleString()}.
        </p>
      ) : null}
    </>
  );
}

function methodDelta(method: MethodCard) {
  if (method.status === "none-landed") return "No orders landed";
  if (method.status === "not-in-region") return "Not split by retailer state";
  if (method.status === "none-in-view") return "No orders in this view";
  if (method.status === "none-in-period") return "No orders in this period";
  const portion = method.share == null ? "" : `${percent(method.share)} of revenue · `;
  return `${portion}${orderCountLabel(method.orders)}${priorSuffix(method.revenue, method.priorRevenue)}`;
}

function totalDelta(current: number, prior: number | null, orders: number, period: ResolvedPeriod) {
  if (!period.from) return `${orderCountLabel(orders)} · All time`;
  return `${orderCountLabel(orders)}${priorSuffix(current, prior)}`;
}

function priorSuffix(current: number, prior: number | null) {
  if (prior == null) return "";
  if (prior === 0) return " · No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return ` · ${sign}${change}% vs last year (${money(prior)})`;
}

function tone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function percent(value: number) {
  return `${Math.round(value * 100)}%`;
}

function orderCountLabel(value: number) {
  return countNoun(value, "order", "orders");
}

function countNoun(value: number, singular: string, plural: string) {
  return `${value.toLocaleString()} ${value === 1 ? singular : plural}`;
}

function count(value: number) {
  return value.toLocaleString();
}


export function compareLabel(period: ResolvedPeriod) {
  if (!period.compareFrom || !period.compareTo) return null;
  return formatShortSpan(period.compareFrom, period.compareTo);
}
