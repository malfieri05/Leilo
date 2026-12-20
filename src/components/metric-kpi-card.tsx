"use client";

import { KpiCard, type KpiCardMeta } from "@/components/kpi-card";
import { useSalesMetric, type MetricOpenInput } from "@/components/sales-metric-scope";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

export function MetricKpiCard({
  metric,
  title,
  tileValue,
  tileKind,
  segment,
  label,
  value,
  delta,
  tone,
  variant,
  share,
  meta,
  flat,
  glyph,
  accent,
  shareBarClass,
  labelClassName,
  revealDeltaOnHover,
  hoverHighlight,
  infoTip,
  className,
}: {
  metric: MetricOpenInput["metric"];
  title: string;
  tileValue: number;
  tileKind: "count" | "money";
  segment?: string | null;
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  variant?: "default" | "hero" | "compact";
  share?: number | null;
  meta?: KpiCardMeta | null;
  flat?: boolean;
  glyph?: string | null;
  accent?: ChannelKey;
  shareBarClass?: string;
  labelClassName?: string;
  revealDeltaOnHover?: boolean;
  hoverHighlight?: boolean;
  infoTip?: string;
  className?: string;
}) {
  const sales = useSalesMetric();
  return (
    <KpiCard
      label={label}
      value={value}
      delta={delta}
      tone={tone}
      variant={variant}
      share={share}
      meta={meta}
      flat={flat}
      glyph={glyph}
      accent={accent}
      shareBarClass={shareBarClass}
      labelClassName={labelClassName}
      revealDeltaOnHover={revealDeltaOnHover}
      hoverHighlight={hoverHighlight}
      infoTip={infoTip}
      className={className}
      onClick={
        sales
          ? () => sales.openMetric({ metric, title, tileValue, tileKind, segment })
          : undefined
      }
    />
  );
}
