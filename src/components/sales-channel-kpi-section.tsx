import type { ReactNode } from "react";
import type { PodMetricKey } from "@/lib/pod-metrics";
import { CHANNEL_COLORS, HeroAreaChart, SALES_OVERVIEW_CHART_COLOR } from "@/components/analytics";
import { InfoTip } from "@/components/info-tip";
import { KpiCard, type KpiCardMeta } from "@/components/kpi-card";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { ChannelRevenueValue } from "@/components/channel-revenue-value";
import { ChannelAccountKpiCard } from "@/components/channel-account-kpi-card";
import { ChannelSkuKpiCard } from "@/components/channel-sku-kpi-card";
import { ThroughRetailersKpiCard } from "@/components/through-retailers-kpi-card";
import { SalesRevenueTreeLeaves, type RevenueTreeThroughLeaf } from "@/components/sales-revenue-tree-leaves";
import { formatMoney } from "@/lib/format/money";
import { OVERVIEW_THROUGH_TIP } from "@/lib/sales-card-info";
import { channelDescriptions } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey, RegionKey, ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel, DistributorFlowRow } from "@/lib/sources/sales-to-through";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

type Metric = {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  glyph?: string;
  share?: number | null;
  meta?: KpiCardMeta | null;
  infoTip?: string;
  /** Raw dollars behind a formatted revenue figure. */
  amount?: number;
  /** Opens the POD list by location. `count` is the number of locations it lists. */
  pods?: { metric: PodMetricKey; count: number };
};

const REVENUE_TREE_ORDER = ["Direct", "KEHE", "DSD", "UNFI"] as const;

const methodChannelKey: Record<(typeof REVENUE_TREE_ORDER)[number], ChannelKey> = {
  Direct: "direct",
  KEHE: "kehe",
  DSD: "dsd",
  UNFI: "unfi",
};

export function SalesChannelKpiSection({
  channel,
  sectionTitle = "Summary",
  primary,
  secondary,
  metrics,
  layout = "stacked",
  query,
  period,
  throughFlows,
  trend,
  trendEmptyMessage,
  throughRetailers,
  accountList,
  skuList,
  metricsGrid,
}: {
  channel: ChannelKey;
  sectionTitle?: string;
  primary: Metric;
  /** Card directly under the headline total. DSD and KEHE use this for sales through. */
  secondary?: Metric;
  metrics: Metric[];
  /** All-channels revenue: total and four methods on the left, trend chart on the right. */
  layout?: "stacked" | "revenue-tree";
  /** Required for clickable method cards in the revenue tree. */
  query?: SalesQuery;
  period?: ResolvedPeriod;
  throughFlows?: DistributorFlowRow[];
  trend?: TrendPoint[];
  trendEmptyMessage?: string;
  /** Replaces the metric cards. Other channels leave this unset. */
  metricsGrid?: ReactNode;
  throughRetailers?: {
    metricLabel: string;
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    periodLabel: string;
    partner?: string | null;
    count: number;
    throughRevenue: number;
  };
  /** Accounts card opens this list on click. Loaded only after the click. */
  accountList?: {
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    partner?: string | null;
    count: number;
  };
  /** SKUs carried card opens this list on click. Loaded only after the click. */
  skuList?: {
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    partner?: string | null;
    count: number;
  };
}) {
  const accent = channelAccent(channel);
  const useTree = layout === "revenue-tree" && channel === "all" && metrics.length >= 4;

  const content = useTree ? (
    <RevenueTree
      primary={primary}
      metrics={metrics}
      channel={channel}
      query={query}
      period={period}
      throughFlows={throughFlows}
      trend={trend}
      trendEmptyMessage={trendEmptyMessage}
    />
  ) : trend ? (
    <HeroRevenueCard
      channel={channel}
      primary={primary}
      secondary={secondary}
      points={trend}
      emptyMessage={trendEmptyMessage}
      metrics={metrics}
      throughRetailers={throughRetailers}
      accountList={accountList}
      skuList={skuList}
      metricsGrid={metricsGrid}
    />
  ) : (
    <>
      <KpiCard
        variant="hero"
        flat
        accent={channel}
        shareBarClass={accent.bar}
        label={primary.label}
        value={primary.value}
        delta={primary.delta}
        tone={primary.tone}
        infoTip={primary.infoTip}
      />
      {metrics.length > 0 ? (
        <div className={`mt-4 grid gap-3 sm:grid-cols-2 ${metrics.length > 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          {metrics.map((metric) => (
            <KpiCard
              key={metric.label}
              flat
              shareBarClass={accent.bar}
              label={metric.label}
              value={metric.value}
              delta={metric.delta}
              tone={metric.tone}
              share={metric.share}
              glyph={metric.glyph}
              infoTip={metric.infoTip}
            />
          ))}
        </div>
      ) : null}
    </>
  );

  // Channel tabs already title the section. The chart card is its own box.
  if (!useTree && trend) return content;

  return (
    <div className={`ark-surface ark-surface-flat p-6 sm:p-7 ${accent.contentChrome}`}>
      {useTree ? (
        <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
          <div className="flex min-w-0 items-center gap-2">
            <h3 className="font-display text-lg text-heading">{sectionTitle}</h3>
            <InfoTip text={channelDescriptions.all} title="How this is counted" ariaLabel={`About ${sectionTitle}`} />
          </div>
          <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${accent.chip}`}>{channelLabel(channel)}</span>
        </div>
      ) : null}
      {content}
    </div>
  );
}

function RevenueTree({
  primary,
  metrics,
  channel,
  query,
  period,
  throughFlows,
  trend,
  trendEmptyMessage,
}: {
  primary: Metric;
  metrics: Metric[];
  channel: ChannelKey;
  query?: SalesQuery;
  period?: ResolvedPeriod;
  throughFlows?: DistributorFlowRow[];
  trend?: TrendPoint[];
  trendEmptyMessage?: string;
}) {
  const accent = channelAccent(channel);
  const ordered = REVENUE_TREE_ORDER.map((label) => metrics.find((metric) => metric.label === label)).filter(
    (metric): metric is Metric => metric != null,
  );
  const throughLeaves = throughFlows?.map(toThroughLeaf);

  return (
    <div className="@container">
    <div className="sales-revenue-tree grid gap-4 @min-[40rem]:grid-cols-[minmax(16rem,1fr)_minmax(0,3fr)] @min-[40rem]:items-stretch">
      <section className="revenue-hero-card flex min-w-0 flex-col gap-4">
        {primary.amount != null ? (
          <MetricKpiCard
            metric="total-revenue"
            title="Total revenue"
            tileValue={primary.amount}
            tileKind="money"
            variant="hero"
            flat
            accent={channel}
            shareBarClass={accent.bar}
            label={primary.label}
            value={primary.value}
            delta={primary.delta}
            tone={primary.tone}
            meta={primary.meta}
            infoTip={primary.infoTip}
          />
        ) : (
          <KpiCard
            variant="hero"
            flat
            accent={channel}
            shareBarClass={accent.bar}
            label={primary.label}
            value={primary.value}
            delta={primary.delta}
            tone={primary.tone}
            meta={primary.meta}
            infoTip={primary.infoTip}
          />
        )}
        <div className="min-w-0">
        {query ? (
          <SalesRevenueTreeLeaves
            query={query}
            metrics={ordered}
            methodChannelKey={methodChannelKey as Record<string, ChannelKey>}
            throughLeaves={throughLeaves}
            region={query.region}
            from={period?.from ?? query.from}
            to={period?.to ?? query.to}
            periodLabel={period?.label ?? ""}
            stack
          />
        ) : (
          <ul className="revenue-mini-grid grid grid-cols-2">
            {ordered.map((metric) => {
              const methodKey = methodChannelKey[metric.label as (typeof REVENUE_TREE_ORDER)[number]] ?? "all";
              const methodAccent = channelAccent(methodKey);
              return (
                <li key={metric.label} data-channel={methodKey} className="sales-revenue-tree__leaf min-w-0">
                  <KpiCard
                    variant="compact"
                    flat
                    accent={methodKey}
                    shareBarClass={methodAccent.bar}
                    label={metric.label}
                    labelClassName={`text-[11px] font-medium uppercase tracking-[0.12em] ${methodAccent.toggleSelected}`}
                    value={metric.value}
                    delta={metric.delta}
                    tone={metric.tone}
                    share={metric.share}
                    meta={metric.meta}
                    glyph={metric.glyph}
                    infoTip={metric.infoTip}
                  />
                </li>
              );
            })}
          </ul>
        )}
        </div>
      </section>
      {trend ? (
        <section className="ark-surface ark-surface-flat flex min-h-[14rem] min-w-0 items-center justify-center p-4 sm:p-6">
          <HeroAreaChart
            points={trend}
            color={SALES_OVERVIEW_CHART_COLOR}
            emptyMessage={trendEmptyMessage}
            className="w-full"
          />
        </section>
      ) : null}
    </div>
    </div>
  );
}

function toThroughLeaf(row: DistributorFlowRow): RevenueTreeThroughLeaf {
  const methodKey = methodChannelKey[row.channel];
  return {
    channel: row.channel,
    methodKey,
    label: retailerCountLabel(row.salesThrough.retailers),
    value: formatMoney(row.salesThrough.revenue),
    delta: throughDelta(row),
    tone: throughTone(row.salesThrough.revenue, row.salesThrough.priorRevenue),
    retailers: row.salesThrough.retailers,
    throughRevenue: row.salesThrough.revenue,
    infoTip: OVERVIEW_THROUGH_TIP,
  };
}

function retailerCountLabel(count: number) {
  return `${count.toLocaleString()} ${count === 1 ? "retailer" : "retailers"}`;
}

function throughDelta(row: DistributorFlowRow) {
  if (row.salesThrough.retailers <= 0 && row.salesThrough.revenue <= 0) {
    return "No retailer sales in this period";
  }
  const prior = row.salesThrough.priorRevenue;
  if (prior == null) return "Sales through";
  if (prior === 0) return "No prior-year revenue";
  const change = Math.round(((row.salesThrough.revenue - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${formatMoney(prior)})`;
}

function throughTone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function HeroRevenueCard({
  channel,
  primary,
  secondary,
  points,
  emptyMessage,
  metrics,
  throughRetailers,
  accountList,
  skuList,
  metricsGrid,
}: {
  channel: ChannelKey;
  primary: Metric;
  secondary?: Metric;
  points: TrendPoint[];
  emptyMessage?: string;
  metrics: Metric[];
  metricsGrid?: ReactNode;
  accountList?: {
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    partner?: string | null;
    count: number;
  };
  skuList?: {
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    partner?: string | null;
    count: number;
  };
  throughRetailers?: {
    metricLabel: string;
    channel: DistributorChannel;
    region: RegionKey;
    from: string | null;
    to: string | null;
    periodLabel: string;
    partner?: string | null;
    count: number;
    throughRevenue: number;
  };
}) {
  const accent = channelAccent(channel);
  const toneClass = primary.tone === "up" ? "text-up" : primary.tone === "down" ? "text-hibiscus" : "text-muted";
  const color =
    channel === "direct"
      ? CHANNEL_COLORS.direct
      : channel === "kehe"
        ? CHANNEL_COLORS.kehe
        : channel === "unfi"
          ? CHANNEL_COLORS.unfi
          : CHANNEL_COLORS.dsd;
  const primaryMeta = primary.meta;
  const metaYoy = primaryMeta?.yoy ?? (primaryMeta ? null : primary.delta);
  const metaOrders = primaryMeta?.orders;

  return (
    <article className={`ark-surface ark-surface-flat ${accent.hero} ${accent.contentChrome} p-6 sm:p-7`}>
      <div className="grid gap-4 lg:grid-cols-[minmax(14.5rem,18.5rem)_minmax(0,1fr)] lg:items-stretch">
        <div className="flex min-w-0 flex-col gap-2 lg:min-h-0">
          <div className="shrink-0 px-0.5 pb-2">
            <p className={`text-xs font-medium uppercase tracking-[0.14em] text-muted${primary.infoTip ? " flex items-start gap-1.5" : ""}`}>
              <span>{primary.label}</span>
              {primary.infoTip ? (
                <InfoTip
                  text={primary.infoTip}
                  title="How this is counted"
                  ariaLabel={`How ${primary.label} is counted`}
                  placement="above"
                />
              ) : null}
            </p>
            <div className="mt-2 flex flex-col gap-1.5">
              <ChannelRevenueValue
                label={primary.label}
                value={primary.value}
                amount={primary.amount}
                metric={primary.label.startsWith("Sales through") ? "channel-through" : "channel-revenue"}
              />
              <div className="flex flex-col gap-0.5 text-xs leading-snug sm:text-[13px]">
                {metaOrders ? <span className="text-muted">{metaOrders}</span> : null}
                {metaYoy ? <span className={toneClass}>{metaYoy}</span> : null}
                {primaryMeta?.prior ? <span className="text-muted">{primaryMeta.prior}</span> : null}
              </div>
            </div>
          </div>
          <div className="grid grid-cols-2 content-start items-start gap-2 overflow-visible">
            {secondary ? (
              <div className="col-span-2">
                {secondary.amount != null ? (
                  <MetricKpiCard
                    metric="channel-through"
                    title={secondary.label}
                    tileValue={secondary.amount}
                    tileKind="money"
                    className="min-w-0"
                    variant="compact"
                    flat
                    revealDeltaOnHover
                    shareBarClass={accent.bar}
                    label={secondary.label}
                    value={secondary.value}
                    delta={secondary.delta}
                    tone={secondary.tone}
                    meta={secondary.meta}
                    infoTip={secondary.infoTip}
                  />
                ) : (
                  <KpiCard
                    className="min-w-0"
                    variant="compact"
                    flat
                    revealDeltaOnHover
                    shareBarClass={accent.bar}
                    label={secondary.label}
                    value={secondary.value}
                    delta={secondary.delta}
                    tone={secondary.tone}
                    meta={secondary.meta}
                    infoTip={secondary.infoTip}
                  />
                )}
              </div>
            ) : null}
            {metricsGrid ?? metrics.map((metric) => {
              const launcher =
                throughRetailers && metric.label === throughRetailers.metricLabel ? throughRetailers : null;
              const accounts = accountList && metric.label === "Accounts" ? accountList : null;
              const skus = skuList && metric.label === "SKUs carried" ? skuList : null;
              const shared = {
                className: "min-w-0",
                variant: "compact" as const,
                flat: true,
                revealDeltaOnHover: true,
                shareBarClass: accent.bar,
                label: metric.label,
                value: metric.value,
                delta: metric.delta,
                tone: metric.tone,
                share: metric.share,
                meta: metric.meta,
                glyph: metric.glyph,
                infoTip: metric.infoTip,
              };
              return launcher ? (
                <ThroughRetailersKpiCard
                  key={metric.label}
                  {...shared}
                  channel={launcher.channel}
                  region={launcher.region}
                  from={launcher.from}
                  to={launcher.to}
                  periodLabel={launcher.periodLabel}
                  partner={launcher.partner}
                  count={launcher.count}
                  throughRevenue={launcher.throughRevenue}
                />
              ) : accounts ? (
                <ChannelAccountKpiCard
                  key={metric.label}
                  {...shared}
                  channel={accounts.channel}
                  region={accounts.region}
                  from={accounts.from}
                  to={accounts.to}
                  partner={accounts.partner}
                  count={accounts.count}
                />
              ) : skus ? (
                <ChannelSkuKpiCard
                  key={metric.label}
                  {...shared}
                  channel={skus.channel}
                  region={skus.region}
                  from={skus.from}
                  to={skus.to}
                  partner={skus.partner}
                  count={skus.count}
                />
              ) : metric.pods ? (
                <MetricKpiCard
                  key={metric.label}
                  {...shared}
                  metric={metric.pods.metric}
                  title={`${metric.label} by location`}
                  tileValue={metric.pods.count}
                  tileKind="count"
                />
              ) : (
                <KpiCard key={metric.label} {...shared} />
              );
            })}
          </div>
        </div>
        <div className="flex min-h-[14rem] min-w-0 items-center justify-center self-stretch">
          <HeroAreaChart points={points} color={color} emptyMessage={emptyMessage} className="w-full max-w-[96%]" />
        </div>
      </div>
    </article>
  );
}

function channelLabel(channel: ChannelKey) {
  if (channel === "all") return "All methods";
  if (channel === "direct") return "Direct";
  if (channel === "kehe") return "KEHE";
  if (channel === "dsd") return "DSD";
  return "UNFI";
}