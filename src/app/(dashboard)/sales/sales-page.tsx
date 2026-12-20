import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { SalesOverviewChrome, SalesOverviewChromeLive } from "@/components/sales-overview-chrome";
import { SalesChannelBody } from "@/components/sales-channel-body";
import { SalesChannelFrame } from "@/components/sales-channel-frame";
import { DataGapsCard } from "@/components/data-gaps-card";
import { DataIssuesSummary } from "@/components/data-issues-summary";
import { SalesMetricProvider } from "@/components/sales-metric-scope";
import { getSessionUser } from "@/lib/auth/server";
import { normalizePartnerName } from "@/lib/sources/dsd/partners";
import { loadSalesDataGaps } from "@/lib/sources/sales-overview";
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
      <Suspense fallback={<ResultsPlaceholder />}>
        <SalesResults searchParams={searchParams} defaultChannel={defaultChannel} />
      </Suspense>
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
  const params = await searchParams;
  const parsed = parseSalesQuery({ ...params, channel: defaultChannel }, await salesNow());
  const storeId = storeParam(params.store);
  const partner =
    parsed.query.channel === "dsd" && parsed.query.partner
      ? normalizePartnerName(parsed.query.partner) || null
      : null;
  const query = partner ? { ...parsed.query, partner } : parsed.query;
  const [gaps, user] = await Promise.all([
    query.channel === "all" ? loadSalesDataGaps(query, parsed.period) : Promise.resolve(null),
    getSessionUser(),
  ]);
  return (
    <SalesMetricProvider query={query} period={parsed.period} today={parsed.today}>
      {query.channel === "all" && gaps ? (
        <DataGapsCard
          counts={gaps}
          userKey={user?.email ?? "anon"}
          extra={
            <Suspense fallback={<p className="py-2 text-xs text-muted">Checking other data issues.</p>}>
              <DataIssuesSummary />
            </Suspense>
          }
        />
      ) : null}
      <SalesChannelFrame channel={query.channel}>
        <SalesChannelBody query={query} period={parsed.period} today={parsed.today} partner={partner} storeId={storeId} />
      </SalesChannelFrame>
    </SalesMetricProvider>
  );
}

async function salesNow() {
  "use cache";
  cacheLife("minutes");
  return new Date();
}

function storeParam(value: string | string[] | undefined) {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw)) return null;
  return raw;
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
