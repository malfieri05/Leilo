import Link from "next/link";
import { SalesLink } from "@/components/sales-filters";
import { formatMoney as money } from "@/lib/format/money";
import { CustomerTypeSection } from "@/components/customer-type-counts";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { SalesChannelKpiSection } from "@/components/sales-channel-kpi-section";
import { RetentionReorderTable } from "@/components/retention-reorder-table";
import { RetentionWinBack } from "@/components/retention-winback";
import { SalesContentAside } from "@/components/sales-content-aside";
import { SalesSection } from "@/components/sales-section";
import { channelAccent } from "@/lib/sales-channel-theme";
import { IndustryMonthlyTable, IndustryTypeSection } from "@/components/industry-type-section";
import { ScrollRegion } from "@/components/scroll-region";
import { TieredDirectPanel } from "@/components/sales-tier-bands";
import { AccountStatusBadge } from "@/components/account-status-badge";
import { SalesOverviewTrends } from "@/components/sales-overview-trends";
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
  type CohortId,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";
import { healthMetricInfo } from "@/lib/sources/account-status";
import { sumTrendSeries, type TrendPoint } from "@/lib/sources/trend-buckets";

export function SalesOverviewView({
  query,
  period,
  report,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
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
      <SalesOverviewBelowView query={query} period={period} below={report} />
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
          sectionTitle="Revenue"
          trend={trend}
          trendEmptyMessage="No method revenue in this period."
          primary={{
            label: "Total revenue",
            value: money(hero.total),
            delta: totalDelta(hero.total, hero.priorTotal, orderCount, period),
            tone: tone(hero.total, hero.priorTotal),
            meta: totalMeta(hero.total, hero.priorTotal, orderCount, period, hero.unfulfilledRevenue),
          }}
          metrics={hero.methods.map((method) => ({
            label: method.label,
            value: money(method.revenue),
            delta: methodDelta(method),
            tone: method.status === "ready" ? tone(method.revenue, method.priorRevenue) : ("flat" as const),
            share: method.share,
            meta: methodMeta(method),
          }))}
        />

        {hero.distributorNote || hero.unclassifiedOrders > 0 || hero.enrichment?.shopifyAccounts ? (
          <SalesContentAside>
            {hero.distributorNote ? <p>{hero.distributorNote}</p> : null}
            {hero.unclassifiedOrders > 0 ? (
              <p className={hero.distributorNote ? "mt-2" : ""}>
                {hero.unclassifiedOrders.toLocaleString()} unclassified orders ({money(hero.unclassifiedRevenue)}) are
                included in total revenue and left off the Direct, KEHE, DSD, and UNFI cards.
              </p>
            ) : null}
            {hero.enrichment && hero.enrichment.shopifyAccounts > 0 ? (
              <p className={hero.distributorNote || hero.unclassifiedOrders > 0 ? "mt-2" : ""}>
                {hero.enrichment.shopifyAccounts.toLocaleString()} HubSpot companies in view.{" "}
                {hero.enrichment.withIndustry.toLocaleString()} have industry_type.{" "}
                {hero.enrichment.needsType.toLocaleString()} still need industry type.{" "}
                <Link href="/accounts?filter=needs-type" className="font-medium text-heading underline">
                  Review accounts
                </Link>
              </p>
            ) : null}
          </SalesContentAside>
        ) : null}

        <CustomerTypeSection
          lifetime={hero.health.lifetime}
          types={hero.health.types}
          activeDistributors={hero.health.activeDistributors}
          periodLabel={period.label}
          title="Location snapshot"
          leading={
            <CohortCard
              query={query}
              id="lifetime"
              value={count(hero.health.lifetime)}
              delta="Ever ordered"
              glyph="∞"
              compact
            />
          }
        />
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
      />
      <div className="@container">
        <div className="grid w-full items-stretch gap-4 @min-[64rem]:grid-cols-2">
          <IndustryTypeSection
            panelTitle="Revenue by Industry Type"
            periodLabel={periodLabel}
            rows={band.industry}
            countLabel="Accounts"
            emptyMessage="No accounts in this view."
            renderTypeExtras={(row) => industryTypeExtras(row as IndustryRow)}
          />
          <Panel title="Monthly revenue by location" action={periodLabel} variant="refined">
            <IndustryMonthlyTable rows={band.industryMonthly} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

export function SalesOverviewBelowView({
  query,
  period,
  below,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  below: SalesOverviewBelow;
}) {
  const contentChrome = channelAccent("all").contentChrome;
  return (
    <div className="flex flex-col gap-10">
      <SalesSection id="accounts" title="Accounts" symbol="accounts">
        <RetentionWinBack
          periodRevenue={below.retention.periodRevenue}
          locationCount={below.retention.locationCount}
          breakout={below.retention.breakout}
          locations={below.retention.locations}
          accounts={below.retention.accounts}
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
            action={`${below.cohort.total.toLocaleString()} accounts`}
            variant="refined"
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
        <Panel title="Bands" action={period.label} variant="refined">
          <TieredDirectPanel
            query={query}
            accounts={below.tierAccounts}
            locations={below.tierLocations}
            periodLabel={period.label}
          />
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
        hoverHighlight={compact}
        infoTip={compact ? healthMetricInfo(cohortTitle(id)) : undefined}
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
