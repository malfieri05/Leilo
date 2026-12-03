import { Suspense } from "react";
import { connection } from "next/server";
import { SalesOverviewChrome, SalesOverviewChromeLive } from "@/components/sales-overview-chrome";
import { SalesChannelBody } from "@/components/sales-channel-body";
import { SalesChannelFrame } from "@/components/sales-channel-frame";
import { ResultsFade } from "@/components/results-fade";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { parseSalesQuery, type ChannelKey, type SalesQuery } from "@/lib/sources/sales-overview-model";

const chromeFallbackQuery: SalesQuery = {
  channel: "all",
  region: "nationwide",
  range: "ytd",
  from: null,
  to: null,
  segment: "industry",
  segmentValue: "",
  cohort: null,
  tier: null,
  partner: null,
};

export function SalesPage({
  searchParams,
  defaultChannel,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  defaultChannel: ChannelKey;
}) {
  const fallbackQuery = { ...chromeFallbackQuery, channel: defaultChannel };
  return (
    <>
      <Suspense
        fallback={
          <SalesOverviewChrome query={fallbackQuery} periodLabel="Year to date" compareLabel={null} />
        }
      >
        <SalesOverviewChromeLive defaultChannel={defaultChannel} />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<ResultsPlaceholder />}>
          <SalesResults searchParams={searchParams} defaultChannel={defaultChannel} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

async function SalesResults({
  searchParams,
  defaultChannel,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  defaultChannel: ChannelKey;
}) {
  await connection();
  const parsed = parseSalesQuery({ ...(await searchParams), channel: defaultChannel });
  const partner =
    parsed.query.channel === "dsd" && parsed.query.partner
      ? normalizePartnerName(parsed.query.partner) || null
      : null;
  const query = partner ? { ...parsed.query, partner } : parsed.query;
  return (
    <SalesChannelFrame channel={query.channel}>
      <SalesChannelBody query={query} period={parsed.period} today={parsed.today} partner={partner} />
    </SalesChannelFrame>
  );
}

function ResultsPlaceholder() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
      {Array.from({ length: 4 }, (_, index) => (
        <div key={index} className="ark-surface h-28 animate-pulse bg-paper/80" />
      ))}
    </div>
  );
}
