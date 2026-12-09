"use client";

import { KpiCard } from "@/components/kpi-card";
import { ThroughRetailersLauncher } from "@/components/through-retailers-dialog";
import type { DistributorChannel } from "@/lib/sources/sales-to-through";
import type { RegionKey } from "@/lib/sources/sales-overview-model";
import type { ComponentProps } from "react";

type CardProps = ComponentProps<typeof KpiCard>;

export function ThroughRetailersKpiCard({
  channel,
  region,
  from,
  to,
  periodLabel,
  partner,
  count,
  throughRevenue,
  ...card
}: CardProps & {
  channel: DistributorChannel;
  region: RegionKey;
  from: string | null;
  to: string | null;
  periodLabel: string;
  partner?: string | null;
  count: number;
  throughRevenue: number;
}) {
  return (
    <ThroughRetailersLauncher
      channel={channel}
      region={region}
      from={from}
      to={to}
      periodLabel={periodLabel}
      partner={partner}
      count={count}
      throughRevenue={throughRevenue}
    >
      {({ open, canOpen }) => <KpiCard {...card} onClick={canOpen ? open : undefined} />}
    </ThroughRetailersLauncher>
  );
}