"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { KpiCard } from "@/components/kpi-card";
import { salesHref, salesHrefLive } from "@/lib/sales-channel";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey, SalesQuery } from "@/lib/sources/sales-overview-model";

type Metric = {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  glyph?: string;
  share?: number | null;
};

export function RevenueTreeMethodCard({
  query,
  methodKey,
  metric,
}: {
  query: SalesQuery;
  methodKey: ChannelKey;
  metric: Metric;
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  const methodAccent = channelAccent(methodKey);
  const selected = query.channel === methodKey;

  const href = salesHref(query, {
    channel: methodKey,
    ...(methodKey !== "dsd" ? { partner: null } : {}),
  });

  function navigate() {
    const next = salesHrefLive(query, {
      channel: methodKey,
      ...(methodKey !== "dsd" ? { partner: null } : {}),
    });
    startTransition(() => {
      router.push(next, { scroll: false });
    });
  }

  return (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        navigate();
      }}
      onMouseEnter={() => router.prefetch(href)}
      onFocus={() => router.prefetch(href)}
      aria-current={selected ? "page" : undefined}
      className={`group/rev-method block origin-center rounded-2xl outline-none transition-[transform,box-shadow] duration-200 ease-out will-change-transform hover:z-10 hover:scale-[1.035] focus-visible:ring-2 focus-visible:ring-purple focus-visible:ring-offset-2 focus-visible:ring-offset-cream motion-reduce:transition-none motion-reduce:hover:scale-100 ${
        selected ? "ring-2 ring-purple ring-offset-2 ring-offset-cream" : ""
      }`}
    >
      <KpiCard
        flat
        accent={methodKey}
        shareBarClass={methodAccent.bar}
        label={metric.label}
        value={metric.value}
        delta={metric.delta}
        tone={metric.tone}
        share={metric.share}
        glyph={metric.glyph}
        labelClassName={`font-semibold ${methodAccent.toggleSelected}`}
        className="h-full transition-shadow duration-200 group-hover/rev-method:shadow-[0_10px_28px_rgba(15,23,42,0.08)]"
      />
    </a>
  );
}