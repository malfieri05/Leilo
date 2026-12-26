import Link from "next/link";
import { PodSnapshot } from "@/components/pod-snapshot";
import { formatMoney as money } from "@/lib/format/money";
import { entityHref } from "@/lib/directory/links";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { Panel } from "@/components/panel";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { RetentionReorderTable } from "@/components/retention-reorder-table";
import { RetentionWinBack } from "@/components/retention-winback";
import { SalesContentAside } from "@/components/sales-content-aside";
import { SalesSection } from "@/components/sales-section";
import { channelAccent } from "@/lib/sales-channel-theme";
import { IndustryMonthlyTable, IndustryTypeSection } from "@/components/industry-type-section";
import { RetailerPresenceTrendPanel } from "@/components/retailer-presence-trend-panel";
import { ScrollRegion } from "@/components/scroll-region";
import { TieredDirectPanel } from "@/components/sales-tier-bands";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { SalesOverviewTrends } from "@/components/sales-overview-trends";
import { CustomerTypeTrendChart } from "@/components/customer-type-trend-chart";
import { AccountLocationLeaders } from "@/components/account-location-leaders";
import type {
  AccountName,
  IndustryRow,
  MethodCard,
  SalesOverview,
  SalesOverviewBelow,
  SalesOverviewHero,
  SalesOverviewTrendsBand,
} from "@/lib/sources/sales-overview";
import {
  cohortTitle,
  formatShortSpan,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import { healthMetricInfo } from "@/lib/sources/account-status-model";
import {
  OVERVIEW_COHORT_TIP,
  OVERVIEW_LEADERS_TIP,
  OVERVIEW_CUSTOMER_TYPE_TREND_TIP,
  OVERVIEW_INDUSTRY_TIP,
  OVERVIEW_METHOD_TIPS,
  OVERVIEW_MONTHLY_LOCATION_TIP,
  OVERVIEW_RETAILERS_TIP,
  OVERVIEW_TIERED_TIP,
  OVERVIEW_TOTAL_TIP,
} from "@/lib/sales-card-info";
import { sumTrendSeries, type TrendPoint } from "@/lib/sources/trend-buckets";

export function SalesOverviewView({
  query,
  period,
  today,
  report,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  report: Extract<SalesOverview, { state: "ready" }>;
}) {
  return (
    <div className="flex flex-col gap-10">
      <SalesOverviewHeroView query={query} period={period} hero={report} trend={sumTrendSeries(report.trends.channels)} />
      <SalesOverviewTrendsView
        periodLabel={period.label}
        band={{
          trends: report.trends,
          skus: report.skus,
          families: report.families,
          lineRevenue: report.lineRevenue,
          orderTotal: report.total,
          industry: report.industry,
          industryMonthly: report.industryMonthly,
        }}
      />
      <SalesOverviewBelowView query={query} period={period} today={today} below={report} />
    </div>
  );
}

export function SalesOverviewHeroView({
  query,
  period,
  hero,
  trend,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  hero: Omit<SalesOverviewHero, "sparkline">;
  trend: TrendPoint[];
}) {
  const orderCount = hero.methods.reduce((sum, method) => sum + method.orders, 0);
  return (
    <div className="flex flex-col gap-10">
      <section aria-label="Revenue" className="flex flex-col gap-4">
        <SalesChannelKpiSection
          channel="all"
          layout="revenue-tree"
          query={query}
          period={period}
          trend={trend}
          trendEmptyMessage="No method revenue in this period."
          primary={{
            label: "Total revenue",
            value: money(hero.total),
            amount: hero.total,
            delta: totalDelta(hero.total, hero.priorTotal, orderCount, period),
            tone: tone(hero.total, hero.priorTotal),
            meta: totalMeta(hero.total, hero.priorTotal, orderCount, period, hero.unfulfilledRevenue),
            infoTip: OVERVIEW_TOTAL_TIP,
          }}
          metrics={hero.methods.map((method) => ({
            label: method.label,
            infoTip: OVERVIEW_METHOD_TIPS[method.label],
            value: money(method.revenue),
            amount: method.revenue,
            delta: methodDelta(method),
            tone: method.status === "ready" ? tone(method.revenue, method.priorRevenue) : ("flat" as const),
            share: method.share,
            meta: methodMeta(method),
          }))}
        />

        {hero.distributorNote ? (
          <SalesContentAside>
            <p>{hero.distributorNote}</p>
          </SalesContentAside>
        ) : null}

        <CustomerTypeSection
          lifetime={hero.health.lifetime}
          types={hero.health.types}
          activeDistributors={hero.health.activeDistributors}
          periodLabel={period.label}
          title="Location snapshot"
          leading={
            <LifetimeSnapshotCard value={hero.health.lifetime} />
          }
        />

        <PodSnapshot pods={hero.pods} periodLabel={period.label} />
      </section>
    </div>
  );
}

export function SalesOverviewTrendsView({
  periodLabel,
  band,
}: {
  periodLabel: string;
  band: SalesOverviewTrendsBand;
}) {
  const families = band.families.filter((family) => family.family !== "Unmapped" || family.revenue > 0);
  return (
    <div className="flex flex-col gap-10">
      <SalesOverviewTrends
        trends={band.trends}
        periodLabel={periodLabel}
        mix={{
          skus: band.skus,
          families,
          lineRevenue: band.lineRevenue,
          orderTotal: band.orderTotal,
        }}
        besideChannel={
          <IndustryTypeSection
            panelTitle="Revenue by Industry Type"
            periodLabel={periodLabel}
            rows={band.industry}
            countLabel="Locations"
            emptyMessage="No locations in this view."
            infoTip={OVERVIEW_INDUSTRY_TIP}
            renderTypeExtras={(row) => industryTypeExtras(row as IndustryRow)}
          />
        }
      />
      <div className="@container">
        <div className="grid w-full items-stretch gap-4 @min-[64rem]:grid-cols-2">
          <RetailerPresenceTrendPanel
            locations={band.trends.accounts}
            accounts={band.trends.accountParents}
            periodLocations={band.trends.periodLocations}
            periodAccounts={band.trends.periodAccounts}
            periodLabel={periodLabel}
            infoTip={OVERVIEW_RETAILERS_TIP}
          />
          <Panel title="Monthly revenue by location" action={periodLabel} variant="refined" infoTip={OVERVIEW_MONTHLY_LOCATION_TIP}>
            <IndustryMonthlyTable rows={band.industryMonthly} />
          </Panel>
          <Panel
            title="Customer type over time"
            action={periodLabel}
            variant="refined"
            infoTip={OVERVIEW_CUSTOMER_TYPE_TREND_TIP}
            className="@min-[64rem]:col-span-2"
          >
            <CustomerTypeTrendChart series={band.trends.customerTypes} />
            <p className="mt-3 text-xs text-muted">
              Month-end counts using the Location snapshot rules. Key, Mature, New, and At Risk come from paid order
              count and recency. Total customer locations is those four combined. Past customer locations use the current
              HubSpot Type, counted once the location has ordered.
            </p>
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function SalesOverviewBelowView({
  query,
  period,
  today,
  below,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  below: SalesOverviewBelow;
}) {
  const contentChrome = channelAccent("all").contentChrome;
  return (
    <div className="flex flex-col gap-10">
      {below.leaders ? (
        <SalesSection
          title="Top accounts"
          symbol="top-accounts"
          description="Locations are each store. Accounts roll stores up to the HubSpot parent."
        >
          <AccountLocationLeaders
            locations={below.leaders.locations}
            accounts={below.leaders.accounts}
            periodLabel={period.label}
            locationName="Location"
            emptyMessage="No store orders in this period."
            infoTip={OVERVIEW_LEADERS_TIP}
          />
        </SalesSection>
      ) : null}

      <SalesSection id="accounts" title="Accounts" symbol="accounts">
        <RetentionWinBack
          periodRevenue={below.retention.periodRevenue}
          locationCount={below.retention.locationCount}
          breakout={below.retention.breakout}
          region={query.region}
          from={period.from}
          to={period.to}
          listVersion={below.listVersion}
          periodLabel={period.label}
          contentChrome={contentChrome}
        />

        <RetentionReorderTable
          years={below.retention.reorderYears}
          defaultYear={below.retention.defaultYear}
          contentChrome={contentChrome}
        />

        {query.cohort && below.cohort ? (
          <Panel
            title={cohortTitle(query.cohort)}
            action={`${below.cohort.total.toLocaleString()} locations`}
            variant="refined"
            infoTip={OVERVIEW_COHORT_TIP}
          >
            <ScrollRegion>
              <AccountList names={below.cohort.names} total={below.cohort.total} />
            </ScrollRegion>
          </Panel>
        ) : null}
      </SalesSection>

      <SalesSection
        title="Tiered Direct"
        symbol="tiers"
        description="Top 15% and Top 30% of Direct accounts and locations by period revenue. Filter by one or more HubSpot industry types (distributors excluded). Accounts roll stores to the HubSpot parent."
      >
        <Panel title="Bands" action={period.label} variant="refined" infoTip={OVERVIEW_TIERED_TIP} csv={false}>
          <TieredDirectPanel
            query={query}
            summary={below.tiers}
            from={period.from}
            to={period.to}
            today={today}
            listVersion={below.listVersion}
            periodLabel={period.label}
          />
        </Panel>
      </SalesSection>
    </div>
  );
}

function LifetimeSnapshotCard({ value }: { value: number }) {
  return (
    <MetricKpiCard
      metric="lifetime"
      title="Lifetime locations"
      tileValue={value}
      tileKind="count"
      label="Lifetime locations"
      value={value.toLocaleString()}
      delta="Locations that have ordered"
      tone="flat"
      flat
      glyph="∞"
      accent="all"
      variant="compact"
      hoverHighlight
      infoTip={healthMetricInfo("Lifetime locations")}
    />
  );
}

function industryTypeExtras(row: IndustryRow) {
  if (row.blankTotal <= 0) return null;
  return (
    <div className="mt-2 font-normal">
      <p className="text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Locations missing a type ({row.blankTotal.toLocaleString()})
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
            {entityHref(account.id) ? (
              <Link href={entityHref(account.id)!} className="name-link font-medium">
                {account.name}
              </Link>
            ) : (
              <span className="font-medium text-heading">{account.name}</span>
            )}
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

function methodMeta(method: MethodCard) {
  if (method.status === "none-landed") return { orders: "No orders landed" };
  if (method.status === "not-in-region") return { orders: "Not split by retailer state" };
  if (method.status === "none-in-view") return { orders: "No orders in this view" };
  if (method.status === "none-in-period") return { orders: "No orders in this period" };
  const compare = priorCompare(method.revenue, method.priorRevenue);
  return {
    shareLabel: method.share == null ? null : `${percent(method.share)} of revenue`,
    orders: orderCountLabel(method.orders),
    yoy: compare.yoy,
    prior: compare.prior,
  };
}

function totalDelta(current: number, prior: number | null, orders: number, period: ResolvedPeriod) {
  if (!period.from) return `${orderCountLabel(orders)} · All time`;
  return `${orderCountLabel(orders)}${priorSuffix(current, prior)}`;
}

function totalMeta(
  current: number,
  prior: number | null,
  orders: number,
  period: ResolvedPeriod,
  unfulfilledRevenue: number,
) {
  const corner = `Unfulfilled Revenue: ${money(unfulfilledRevenue)}`;
  if (!period.from) {
    return { orders: `${orderCountLabel(orders)} · All time`, corner };
  }
  const compare = priorCompare(current, prior);
  return {
    orders: orderCountLabel(orders),
    yoy: compare.yoy,
    prior: compare.prior,
    corner,
  };
}

function priorSuffix(current: number, prior: number | null) {
  const compare = priorCompare(current, prior);
  if (!compare.yoy) return "";
  return compare.prior ? ` · ${compare.yoy} ${compare.prior}` : ` · ${compare.yoy}`;
}

function priorCompare(current: number, prior: number | null): { yoy: string | null; prior: string | null } {
  if (prior == null) return { yoy: null, prior: null };
  if (prior === 0) return { yoy: "No prior-year revenue", prior: null };
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return {
    yoy: `${sign}${change}% vs last year`,
    prior: `(${money(prior)})`,
  };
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
