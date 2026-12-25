import { Suspense } from "react";
import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import { KeheFillInventoryView } from "@/components/kehe-fill-inventory-view";
import { Panel } from "@/components/panel";
import { SalesChannelFrame } from "@/components/sales-channel-frame";
import { SalesOverviewChrome, SalesOverviewChromeLive } from "@/components/sales-overview-chrome";
import { MethodCheckFor } from "@/components/supply/dc-method-check";
import { KehePoCheckFor } from "@/components/supply/kehe-po-check";
import { KeheOpenPosFor } from "@/components/supply/kehe-open-pos";
import { DcSupplyPanels, DiscontinuationRiskList } from "@/components/supply/dc-supply-section";
import { WeeksOfSupplySection } from "@/components/supply/weeks-of-supply";
import { loadKeheOverview } from "@/lib/sources/kehe-overview";
import { parseSalesQuery, type SalesQuery } from "@/lib/sources/sales-overview-model";
import { loadDcSupply } from "@/lib/supply/dc-supply-load";
import { loadWeeksOfSupply } from "@/lib/supply/load";

export const metadata: Metadata = { title: "Stock Status / Fill Rates" };

const chromeFallbackQuery: SalesQuery = {
  channel: "kehe",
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
          />
        }
      >
        <SalesOverviewChromeLive defaultChannel="kehe" pathMode="fill-inventory" />
      </Suspense>
      <Suspense fallback={<ResultsPlaceholder />}>
        <FillInventoryResults searchParams={searchParams} />
      </Suspense>
    </>
  );
}

async function FillInventoryResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const now = await salesNow();
  const parsed = parseSalesQuery({ ...params, channel: "kehe" }, now);
  const storeId = storeParam(params.store);
  const [report, supply, dcSupply] = await Promise.all([
    loadKeheOverview(parsed.query.region, parsed.period, parsed.today, storeId),
    loadWeeksOfSupply(parsed.today),
    loadDcSupply(now),
  ]);

  return (
    <SalesChannelFrame channel="kehe">
      <div className="mb-10 flex flex-col gap-10">
        <DiscontinuationRiskList result={dcSupply} />
        <WeeksOfSupplySection result={supply} />
      </div>
      {report.state === "no-database" ? (
        <Panel title="Stock Status / Fill Rates">
          <p className="text-sm text-muted">The database is not connected.</p>
        </Panel>
      ) : null}
      {report.state === "error" ? (
        <Panel title="Stock Status / Fill Rates">
          <p className="text-sm text-hibiscus">{report.message}</p>
        </Panel>
      ) : null}
      {report.state === "ready" ? (
        <KeheFillInventoryView
          report={report}
          period={parsed.period}
          query={parsed.query}
          afterStock={
            <>
              <DcSupplyPanels result={dcSupply} />
              <KeheOpenPosFor result={dcSupply} />
              <MethodCheckFor result={dcSupply} />
              <KehePoCheckFor result={dcSupply} />
            </>
          }
        />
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
