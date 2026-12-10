"use client";

import dynamic from "next/dynamic";
import { useState, type ComponentProps } from "react";
import { KpiCard } from "@/components/kpi-card";
import type { RegionKey } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";

const ChannelSkuDialog = dynamic(
  () => import("@/components/channel-sku-dialog").then((mod) => mod.ChannelSkuDialog),
  { ssr: false },
);

type CardProps = ComponentProps<typeof KpiCard>;

export function ChannelSkuKpiCard({
  channel,
  region,
  from,
  to,
  partner,
  count,
  ...card
}: CardProps & {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  partner?: string | null;
  count: number;
}) {
  const [open, setOpen] = useState(false);
  const canOpen = count > 0;
  return (
    <>
      <KpiCard {...card} onClick={canOpen ? () => setOpen(true) : undefined} />
      {open ? (
        <ChannelSkuDialog
          channel={channel}
          region={region}
          from={from}
          to={to}
          partner={partner ?? null}
          title={card.label}
          detail={card.delta}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </>
  );
}
