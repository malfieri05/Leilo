import { Suspense } from "react";
import { cacheLife } from "next/cache";
import { SalesOverviewChrome, SalesOverviewChromeLive } from "@/components/sales-overview-chrome";
import { SalesChannelBody } from "@/components/sales-channel-body";
import { SalesChannelFrame } from "@/components/sales-channel-frame";
import { SalesMetricProvider } from "@/components/sales-metric-scope";
import { DsdPartnerFilter } from "@/components/dsd-partner-filter";
import { loadDsdHero } from "@/lib/sources/dsd-overview";
import { DSD_PARTNERS, normalizePartnerName } from "@/lib/sources/dsd/partners";
import { parseSalesQuery, type ChannelKey, type SalesQuery } from "@/lib/sources/sales-overview-model";

const chromeFallbackQuery: SalesQuery = {
  channel: "all",
  region: "nationwide",
  range: "ytd",
  from: null,
  to: null,
  year: null,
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
        <SalesOverviewChromeLive
          defaultChannel={defaultChannel}
          extra={
            defaultChannel === "dsd" ? (
              <Suspense fallback={<DsdPartnerFilter query={fallbackQuery} options={DSD_PARTNERS} />}>
                <DsdPartners searchParams={searchParams} />
              </Suspense>
            ) : null
          }
        />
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
  const { parsed, query, partner } = await salesQuery(params, defaultChannel);
  const storeId = storeParam(params.store);
  return (
    <SalesMetricProvider query={query} period={parsed.period} today={parsed.today}>
      <SalesChannelFrame channel={query.channel}>
        <SalesChannelBody query={query} period={parsed.period} today={parsed.today} partner={partner} storeId={storeId} />
      </SalesChannelFrame>
    </SalesMetricProvider>
  );
}

async function salesQuery(params: Record<string, string | string[] | undefined>, defaultChannel: ChannelKey) {
  const parsed = parseSalesQuery({ ...params, channel: defaultChannel }, await salesNow());
  const partner =
    parsed.query.channel === "dsd" && parsed.query.partner
      ? normalizePartnerName(parsed.query.partner) || null
      : null;
  return { parsed, partner, query: partner ? { ...parsed.query, partner } : parsed.query };
}

/** The Distributor dropdown. Same cached load as the DSD numbers, which knows partners that only appear on orders. */
async function DsdPartners({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { parsed, query, partner } = await salesQuery(await searchParams, "dsd");
  const report = await loadDsdHero(query.region, parsed.period, partner);
  return <DsdPartnerFilter query={query} options={report.state === "ready" ? report.knownPartners : DSD_PARTNERS} />;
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
