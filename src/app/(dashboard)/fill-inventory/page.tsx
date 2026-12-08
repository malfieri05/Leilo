import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { KeheFillInventoryView } from "@/components/kehe-fill-inventory-view";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { SalesChannelFrame } from "@/components/sales-channel-frame";
import { SalesOverviewChrome, SalesOverviewChromeLive } from "@/components/sales-overview-chrome";
import { loadKeheOverview } from "@/lib/sources/kehe-overview";
import { parseSalesQuery, type SalesQuery } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Fill Rate" };

const chromeFallbackQuery: SalesQuery = {
  channel: "kehe",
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

export default function FillInventoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <>
      <Suspense
        fallback={
          <SalesOverviewChrome
            query={chromeFallbackQuery}
            periodLabel="Year to date"
            compareLabel={null}
            pathMode="fill-inventory"
            showChannelFilter={false}
          />
        }
      >
        <SalesOverviewChromeLive
          defaultChannel="kehe"
          pathMode="fill-inventory"
          showChannelFilter={false}
        />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<ResultsPlaceholder />}>
          <FillInventoryResults searchParams={searchParams} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

async function FillInventoryResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const parsed = parseSalesQuery({ ...params, channel: "kehe" }, await salesNow());
  const storeId = storeParam(params.store);
  const report = await loadKeheOverview(parsed.query.region, parsed.period, parsed.today, storeId);

  return (
    <SalesChannelFrame channel="kehe">
      {report.state === "no-database" ? (
        <Panel title="Fill Rate">
          <p className="text-sm text-muted">The database is not connected.</p>
        </Panel>
      ) : null}
      {report.state === "error" ? (
        <Panel title="Fill Rate">
          <p className="text-sm text-hibiscus">{report.message}</p>
        </Panel>
      ) : null}
      {report.state === "ready" ? (
        <KeheFillInventoryView report={report} period={parsed.period} query={parsed.query} />
      ) : null}
    </SalesChannelFrame>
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
