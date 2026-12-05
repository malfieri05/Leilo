import { CHANNEL_COLORS, HeroAreaChart, SINGLE_SERIES_COLOR } from "@/components/analytics";
import { InfoTip } from "@/components/info-tip";
import { KpiCard } from "@/components/kpi-card";
import { SalesRevenueTreeLeaves, type RevenueTreeThroughLeaf } from "@/components/sales-revenue-tree-leaves";
import { formatMoney } from "@/lib/format/money";
import { channelDescriptions } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey, ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import type { DistributorFlowRow } from "@/lib/sources/sales-to-through";
import type { TrendPoint } from "@/lib/sources/trend-buckets";

type Metric = {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  glyph?: string;
  share?: number | null;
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
  metrics,
  layout = "stacked",
  query,
  period,
  throughFlows,
  trend,
  trendEmptyMessage,
}: {
  channel: ChannelKey;
  sectionTitle?: string;
  primary: Metric;
  metrics: Metric[];
  /** All-channels revenue: total centered above four methods with connector lines. */
  layout?: "stacked" | "revenue-tree";
  /** Required for clickable method cards in the revenue tree. */
  query?: SalesQuery;
  period?: ResolvedPeriod;
  throughFlows?: DistributorFlowRow[];
  trend?: TrendPoint[];
  trendEmptyMessage?: string;
}) {
  const accent = channelAccent(channel);
  const useTree = layout === "revenue-tree" && channel === "all" && metrics.length >= 4;

  return (
    <div className={`ark-surface ark-surface-flat rounded-2xl p-4 sm:p-5 ${useTree ? "sm:p-6" : ""} ${accent.contentChrome}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <h3 className="font-display text-lg text-heading">{sectionTitle}</h3>
          {channel === "all" ? (
            <InfoTip text={channelDescriptions.all} title="How this is counted" ariaLabel={`About ${sectionTitle}`} />
          ) : null}
        </div>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${accent.chip}`}>{channelLabel(channel)}</span>
      </div>

      {useTree ? (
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
      ) : (
        <>
          {trend ? (
            <HeroRevenueCard
              channel={channel}
              primary={primary}
              points={trend}
              emptyMessage={trendEmptyMessage}
              metrics={metrics}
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
                    />
                  ))}
                </div>
              ) : null}
            </>
          )}
        </>
      )}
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
    <div className="sales-revenue-tree mx-auto flex w-full flex-col items-center">
      {trend ? (
        <div className="mb-6 mx-auto w-[80%]">
          <HeroAreaChart
            points={trend}
            color={SINGLE_SERIES_COLOR}
            emptyMessage={trendEmptyMessage}
            className="w-full"
            compact
          />
        </div>
      ) : null}
      <div className="w-full max-w-md text-center sm:max-w-lg">
        <KpiCard
          variant="hero"
          flat
          accent={channel}
          shareBarClass={accent.bar}
          label={primary.label}
          value={primary.value}
          delta={primary.delta}
          tone={primary.tone}
          className="mx-auto"
        />
      </div>

      <RevenueTreeConnectors className="mt-1 hidden w-full lg:block" />

      <div className="block h-3 w-full lg:hidden" aria-hidden />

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
        />
      ) : (
        <ul className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
          {ordered.map((metric) => {
            const methodKey = methodChannelKey[metric.label as (typeof REVENUE_TREE_ORDER)[number]] ?? "all";
            const methodAccent = channelAccent(methodKey);
            return (
              <li key={metric.label} className="sales-revenue-tree__leaf min-w-0">
                <KpiCard
                  flat
                  accent={methodKey}
                  shareBarClass={methodAccent.bar}
                  label={metric.label}
                  labelClassName={`text-xs uppercase tracking-[0.14em] ${methodAccent.toggleSelected}`}
                  value={metric.value}
                  delta={metric.delta}
                  tone={metric.tone}
                  share={metric.share}
                  glyph={metric.glyph}
                  className="h-full"
                />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function RevenueTreeConnectors({ className }: { className?: string }) {
  return (
    <div className={`sales-revenue-tree__connectors relative h-14 ${className ?? ""}`} aria-hidden>
      <svg
        className="sales-revenue-tree__lines absolute inset-0 h-full w-full text-sky/40"
        viewBox="0 0 100 56"
        preserveAspectRatio="none"
        role="presentation"
      >
        <path
          d="M 50 0 V 22"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M 12.5 22 H 87.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M 12.5 22 V 56 M 37.5 22 V 56 M 62.5 22 V 56 M 87.5 22 V 56"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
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
  points,
  emptyMessage,
  metrics,
}: {
  channel: ChannelKey;
  primary: Metric;
  points: TrendPoint[];
  emptyMessage?: string;
  metrics: Metric[];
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

  return (
    <article className={`ark-surface ark-surface-flat ${accent.hero} ${accent.contentChrome} border border-line/80 p-5 sm:p-6`}>
      <div className="grid gap-5 lg:grid-cols-[minmax(14.5rem,18.5rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-2 self-start">
          <div className="px-0.5 pb-4">
            <p className="text-xs font-medium uppercase tracking-[0.14em] text-muted">{primary.label}</p>
            <p className="mt-2 font-display text-4xl tabular-nums leading-none text-heading sm:text-[2.75rem]">{primary.value}</p>
            <p className={`mt-3 text-sm leading-snug ${toneClass}`}>{primary.delta}</p>
          </div>
          {metrics.map((metric) => (
            <KpiCard
              key={metric.label}
              variant="compact"
              flat
              shareBarClass={accent.bar}
              label={metric.label}
              value={metric.value}
              delta={metric.delta}
              tone={metric.tone}
              share={metric.share}
              glyph={metric.glyph}
            />
          ))}
        </div>
        <div className="flex min-h-[18.7rem] min-w-0 items-center justify-center self-stretch">
          <HeroAreaChart points={points} color={color} emptyMessage={emptyMessage} className="w-[85%]" />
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