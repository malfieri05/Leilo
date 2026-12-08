"use client";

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
  showChannelFilter = true,
}: {
  defaultChannel: ChannelKey;
  pathMode?: "sales" | "fill-inventory";
  showChannelFilter?: boolean;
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
      showChannelFilter={showChannelFilter}
    />
  );
}

export function SalesOverviewChrome({
  query,
  periodLabel,
  compareLabel,
  pathMode = "sales",
  showChannelFilter = true,
}: {
  query: SalesQuery;
  periodLabel: string;
  compareLabel: string | null;
  pathMode?: "sales" | "fill-inventory";
  showChannelFilter?: boolean;
}) {
  return (
    <SalesFilters
      query={query}
      periodLabel={periodLabel}
      compareLabel={compareLabel}
      showChannelFilter={showChannelFilter}
      pathMode={pathMode}
    />
  );
}

function compareText(period: ResolvedPeriod) {
  if (!period.compareFrom || !period.compareTo) return null;
  return formatShortSpan(period.compareFrom, period.compareTo);
}