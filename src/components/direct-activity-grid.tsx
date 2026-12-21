"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { KpiCard } from "@/components/kpi-card";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { DirectActivityDays, DirectActivityKind } from "@/lib/sources/direct-activity-list";
import { directActivityTip } from "@/lib/sales-card-info";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import { podMetrics } from "@/lib/pod-metrics";
import type { ChannelPods } from "@/lib/sources/channel-pods";
import type { RegionKey } from "@/lib/sources/sales-overview-model";

const DirectActivityDialog = dynamic(
  () => import("@/components/direct-activity-dialog").then((mod) => mod.DirectActivityDialog),
  { ssr: false },
);

type Card = {
  label: string;
  value: number;
  delta: string;
  glyph?: string;
  kind?: DirectActivityKind;
  days?: DirectActivityDays;
};

export function DirectActivityGrid({
  region,
  today,
  pods,
  active30,
  active60,
  active90,
  account30,
  account60,
  account90,
}: {
  region: RegionKey;
  today: string;
  pods: ChannelPods;
  active30: number;
  active60: number;
  active90: number;
  account30: number;
  account60: number;
  account90: number;
}) {
  const [open, setOpen] = useState<Card | null>(null);
  const bar = channelAccent("direct").bar;
  const cards: Card[] = [
    { label: "Locations 30d", value: active30, delta: "As of today", kind: "locations", days: 30 },
    { label: "Accounts 30d", value: account30, delta: "Parent company", kind: "accounts", days: 30 },
    { label: "Locations 60d", value: active60, delta: "As of today", kind: "locations", days: 60 },
    { label: "Accounts 60d", value: account60, delta: "Parent company", kind: "accounts", days: 60 },
    { label: "Locations 90d", value: active90, delta: "As of today", kind: "locations", days: 90 },
    { label: "Accounts 90d", value: account90, delta: "Parent company", kind: "accounts", days: 90 },
  ];

  return (
    <>
      {podMetrics(pods).map((metric) => (
        <MetricKpiCard
          key={metric.label}
          className="min-w-0"
          variant="compact"
          flat
          revealDeltaOnHover
          shareBarClass={bar}
          label={metric.label}
          value={metric.value}
          delta={metric.delta}
          tone="flat"
          glyph={metric.glyph}
          infoTip={metric.infoTip}
          metric={metric.pods.metric}
          title={`${metric.label} by location`}
          tileValue={metric.pods.count}
          tileKind="count"
        />
      ))}
      {cards.map((card) => {
        const canOpen = card.kind != null && card.days != null && card.value > 0;
        return (
          <KpiCard
            key={card.label}
            className="min-w-0"
            variant="compact"
            flat
            revealDeltaOnHover
            shareBarClass={bar}
            label={card.label}
            value={card.value.toLocaleString()}
            delta={card.delta}
            tone="flat"
            glyph={card.glyph}
            infoTip={card.kind && card.days ? directActivityTip(card.kind, card.days) : undefined}
            onClick={canOpen ? () => setOpen(card) : undefined}
          />
        );
      })}
      {open?.kind && open.days ? (
        <DirectActivityDialog
          region={region}
          today={today}
          kind={open.kind}
          days={open.days}
          title={open.label}
          detail={open.delta}
          onClose={() => setOpen(null)}
        />
      ) : null}
    </>
  );
}
