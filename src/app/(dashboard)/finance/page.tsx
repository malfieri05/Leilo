import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { FinanceChrome, FinanceChromeLive } from "@/components/finance-chrome";
import { FinanceView } from "@/components/finance-view";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { loadGroceryFinanceContext } from "@/lib/sources/finance-grocery";
import { parseSalesQuery, type SalesQuery } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Finance" };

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

export default function FinancePage({ searchParams }: PageProps<"/finance">) {
  return (
    <>
      <Suspense
        fallback={
          <FinanceChrome query={chromeFallbackQuery} periodLabel="Year to date" compareLabel={null} />
        }
      >
        <FinanceChromeLive />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<FinancePlaceholder />}>
          <FinanceResults searchParams={searchParams} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

async function FinanceResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const parsed = parseSalesQuery(await searchParams);
  const grocery = await loadGroceryFinanceContext(parsed.query.region, parsed.period);
  if (grocery.state === "no-database") {
    return (
      <Panel title="Database">
        <p className="text-sm text-muted">Add DATABASE_URL to run grocery ROI against synced retailers.</p>
      </Panel>
    );
  }
  if (grocery.state === "error") {
    return (
      <Panel title="Finance">
        <p className="text-sm text-hibiscus">{grocery.message}</p>
      </Panel>
    );
  }
  return <FinanceView grocery={grocery} />;
}

function FinancePlaceholder() {
  return <div className="h-48 animate-pulse rounded-[10px] bg-paper ring-1 ring-line" aria-hidden />;
}