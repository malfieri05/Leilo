"use client";

import { useRouter } from "next/navigation";
import { useTransition, type KeyboardEvent } from "react";
import { KpiCard, type KpiCardMeta } from "@/components/kpi-card";
import { useSalesMetric } from "@/components/sales-metric-scope";
import type { MetricKey } from "@/lib/metric-records-model";
import { ThroughRetailersLauncher } from "@/components/through-retailers-dialog";
import { salesHrefLive } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";
import {
  type ChannelKey,
  type RegionKey,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

type Metric = {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  glyph?: string;
  share?: number | null;
  meta?: KpiCardMeta | null;
  infoTip?: string;
  amount?: number;
};

const METHOD_METRIC: Record<string, MetricKey> = {
  Direct: "method-direct",
  KEHE: "method-kehe",
  DSD: "method-dsd",
  UNFI: "method-unfi",
};

export type RevenueTreeThroughLeaf = {
  channel: DistributorChannel;
  methodKey: ChannelKey;
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  retailers: number;
  throughRevenue: number;
  infoTip?: string;
};

const TREE_LEAF_HOVER =
  "block h-full cursor-pointer rounded-[10px] outline-none transition-transform duration-200 ease-out hover:scale-[1.02] focus-visible:ring-2 focus-visible:ring-purple/35 motion-reduce:transition-none motion-reduce:hover:scale-100";

function methodLabelClass(methodKey: ChannelKey) {
  const { toggleSelected } = channelAccent(methodKey);
  return `text-xs uppercase tracking-[0.14em] ${toggleSelected}`;
}

export function SalesRevenueTreeLeaves({
  query,
  metrics,
  methodChannelKey,
  throughLeaves,
  region,
  from,
  to,
  periodLabel,
  stack = false,
}: {
  query: SalesQuery;
  metrics: Metric[];
  methodChannelKey: Record<string, ChannelKey>;
  throughLeaves?: RevenueTreeThroughLeaf[];
  region: RegionKey;
  from: string | null;
  to: string | null;
  periodLabel: string;
  stack?: boolean;
}) {
  const router = useRouter();
  const sales = useSalesMetric();
  const [, startTransition] = useTransition();
  const hasThrough = (throughLeaves?.length ?? 0) > 0;
  const throughByChannel = new Map((throughLeaves ?? []).map((leaf) => [leaf.channel, leaf]));

  function hrefFor(channel: ChannelKey) {
    const patch: Partial<SalesQuery> = { channel };
    if (channel !== "dsd") patch.partner = null;
    return salesHrefLive(query, patch);
  }

  function go(channel: ChannelKey) {
    startTransition(() => {
      router.push(hrefFor(channel), { scroll: false });
    });
  }

  function prefetch(channel: ChannelKey) {
    router.prefetch(hrefFor(channel));
  }

  function onKeyActivate(event: KeyboardEvent, channel: ChannelKey) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    go(channel);
  }

  return (
    <ul
      className={
        stack
          ? "revenue-mini-grid grid grid-cols-2"
          : `grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4 ${
              hasThrough ? "grid-rows-[auto_2.5rem_auto] gap-x-3 lg:gap-x-4" : ""
            }`
      }
    >
      {metrics.map((metric) => {
        const methodKey = methodChannelKey[metric.label] ?? "all";
        const methodAccent = channelAccent(methodKey);
        const through = hasThrough ? throughByChannel.get(metric.label as DistributorChannel) : undefined;
        return (
          <li
            key={metric.label}
            data-channel={methodKey}
            className={`sales-revenue-tree__leaf min-w-0 ${stack ? "" : "col-span-1"} ${
              !stack && hasThrough ? "row-span-3 grid grid-rows-subgrid" : ""
            }`}
          >
            <div
              role="button"
              tabIndex={0}
              aria-label={`Show ${metric.label}`}
              className={TREE_LEAF_HOVER}
              onClick={() => go(methodKey)}
              onKeyDown={(event) => onKeyActivate(event, methodKey)}
              onPointerEnter={() => prefetch(methodKey)}
              onFocus={() => prefetch(methodKey)}
            >
              <KpiCard
                variant={stack ? "compact" : "default"}
                flat
                accent={methodKey}
                shareBarClass={methodAccent.bar}
                label={metric.label}
                labelClassName={methodLabelClass(methodKey)}
                value={metric.value}
                delta={metric.delta}
                tone={metric.tone}
                share={metric.share}
                meta={metric.meta}
                glyph={metric.glyph}
                infoTip={metric.infoTip}
                className="h-full"
                valueAction={
                  sales && metric.amount != null && METHOD_METRIC[metric.label]
                    ? () =>
                        sales.openMetric({
                          metric: METHOD_METRIC[metric.label],
                          title: `${metric.label} revenue`,
                          tileValue: metric.amount ?? 0,
                          tileKind: "money",
                        })
                    : undefined
                }
              />
            </div>
            {hasThrough ? (
              through ? (
                <>
                  {stack ? null : <RevenueTreeStem />}
                  <ThroughRetailersLeaf
                    leaf={through}
                    region={region}
                    from={from}
                    to={to}
                    periodLabel={periodLabel}
                    partner={query.partner}
                  />
                </>
              ) : stack ? null : (
                <>
                  <div aria-hidden />
                  <div aria-hidden />
                </>
              )
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function ThroughRetailersLeaf({
  leaf,
  region,
  from,
  to,
  periodLabel,
  partner,
}: {
  leaf: RevenueTreeThroughLeaf;
  region: RegionKey;
  from: string | null;
  to: string | null;
  periodLabel: string;
  partner: string | null;
}) {
  const methodAccent = channelAccent(leaf.methodKey);

  function onKeyOpen(event: KeyboardEvent, open: () => void) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    open();
  }

  return (
    <ThroughRetailersLauncher
      channel={leaf.channel}
      region={region}
      from={from}
      to={to}
      periodLabel={periodLabel}
      partner={partner}
      count={leaf.retailers}
      throughRevenue={leaf.throughRevenue}
    >
      {({ open, canOpen }) => (
        <div
          role={canOpen ? "button" : undefined}
          tabIndex={canOpen ? 0 : undefined}
          aria-haspopup={canOpen ? "dialog" : undefined}
          aria-label={canOpen ? `${leaf.label} sales through ${leaf.channel}` : undefined}
          className={canOpen ? TREE_LEAF_HOVER : "block h-full"}
          onClick={canOpen ? open : undefined}
          onKeyDown={canOpen ? (event) => onKeyOpen(event, open) : undefined}
        >
          <KpiCard
            flat
            accent={leaf.methodKey}
            shareBarClass={methodAccent.bar}
            label={leaf.label}
            labelClassName={methodLabelClass(leaf.methodKey)}
            value={leaf.value}
            delta={leaf.delta}
            tone={leaf.tone}
            infoTip={leaf.infoTip}
            className="h-full"
          />
        </div>
      )}
    </ThroughRetailersLauncher>
  );
}

function RevenueTreeStem() {
  return (
    <div className="flex h-full w-full justify-center" aria-hidden>
      <svg className="h-full w-3 text-purple/40" viewBox="0 0 12 40" preserveAspectRatio="none" role="presentation">
        <path
          d="M 6 0 V 40"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.25"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    </div>
  );
}