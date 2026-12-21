"use client";

import type { ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { SalesFilters } from "@/components/sales-filters";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import {
  formatShortSpan,
  headerPeriodLabel,
  parseSalesQuery,
  type ChannelKey,
  type ResolvedPeriod,
  type SalesQuery,
} from "@/lib/sources/sales-overview-model";

export function SalesOverviewChromeLive({
  defaultChannel,
  pathMode = "sales",
  extra,
}: {
  defaultChannel: ChannelKey;
  pathMode?: "sales" | "fill-inventory";
  extra?: ReactNode;
}) {
  const search = useSearchParams();
  const input: Record<string, string> = {};
  search.forEach((value, key) => {
    input[key] = value;
  });
  const parsed = parseSalesQuery({ ...input, channel: defaultChannel });
  const partner =
    parsed.query.channel === "dsd" && parsed.query.partner
      ? normalizePartnerName(parsed.query.partner) || null
      : null;
  const query = partner ? { ...parsed.query, partner } : parsed.query;

  return (
    <SalesOverviewChrome
      query={query}
      periodLabel={headerPeriodLabel(parsed.period)}
      compareLabel={compareText(parsed.period)}
      pathMode={pathMode}
      extra={extra}
    />
  );
}

export function SalesOverviewChrome({
  query,
  periodLabel,
  compareLabel,
  pathMode = "sales",
  extra,
}: {
  query: SalesQuery;
  periodLabel: string;
  compareLabel: string | null;
  pathMode?: "sales" | "fill-inventory";
  extra?: ReactNode;
}) {
  return (
    <SalesFilters
      query={query}
      periodLabel={periodLabel}
      compareLabel={compareLabel}
      extra={extra}
      pathMode={pathMode}
    />
  );
}

function compareText(period: ResolvedPeriod) {
  if (!period.compareFrom || !period.compareTo) return null;
  return formatShortSpan(period.compareFrom, period.compareTo);
}