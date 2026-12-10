"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { KpiCard } from "@/components/kpi-card";
import type { RegionKey } from "@/lib/sources/sales-overview-model";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";
import type { ComponentProps } from "react";

const ChannelAccountDialog = dynamic(
  () => import("@/components/channel-account-dialog").then((mod) => mod.ChannelAccountDialog),
  { ssr: false },
);

type CardProps = ComponentProps<typeof KpiCard>;

export function ChannelAccountKpiCard({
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
        <ChannelAccountDialog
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
