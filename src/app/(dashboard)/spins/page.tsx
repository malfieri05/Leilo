import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { SpinsChrome } from "@/components/spins-chrome";
import { SpinsChromeLoader } from "@/components/spins-chrome-loader";
import { SpinsView } from "@/components/spins-view";
import { loadSpins } from "@/lib/sources/spins-overview";
import { parseSpinsQuery, type SpinsQuery } from "@/lib/sources/spins-model";
import { spinsDriveLive } from "@/lib/sources/spins/spins-connection";

export const metadata: Metadata = { title: "Competition" };

const chromeFallbackQuery: SpinsQuery = {
  report: "brand-rank",
  weeks: 12,
  dump: null,
  scope: "competitors",
};

export default function SpinsPage({ searchParams }: PageProps<"/spins">) {
  return (
    <>
      <Suspense fallback={<SpinsChrome query={chromeFallbackQuery} dumps={[]} />}>
        <SpinsChromeLoader searchParams={searchParams} />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<SpinsFallback />}>
          <SpinsResults searchParams={searchParams} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

async function SpinsResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const query = parseSpinsQuery(await searchParams);
  const apiConfigured = Boolean(process.env.SPINS_API_KEY?.trim() && process.env.SPINS_API_URL?.trim());
  const driveConfigured = spinsDriveLive();
  return <SpinsBody query={query} apiConfigured={apiConfigured} driveConfigured={driveConfigured} />;
}

async function SpinsBody({
  query,
  apiConfigured,
  driveConfigured,
}: {
  query: SpinsQuery;
  apiConfigured: boolean;
  driveConfigured: boolean;
}) {
  const report = await loadSpins(query);
  if (report.state === "no-database") {
    return (
      <Panel title="Database" variant="refined">
        <p className="text-sm text-muted">Add DATABASE_URL to load SPINS extracts.</p>
      </Panel>
    );
  }
  if (report.state === "error") {
    return (
      <Panel title="Could not load SPINS" variant="refined">
        <p className="text-sm text-muted">{report.message}</p>
      </Panel>
    );
  }
  return <SpinsView report={report} query={query} apiConfigured={apiConfigured} driveConfigured={driveConfigured} />;
}

function SpinsFallback() {
  return (
    <div className="ark-surface ark-surface-flat sales-content-chrome-all rounded-2xl p-4 sm:p-5" aria-hidden>
      <div className="mb-4 border-b border-line/70 pb-3">
        <h3 className="font-display text-lg text-heading">Summary</h3>
      </div>
      <KpiCard variant="hero" flat accent="all" label="In-view dollars" value="—" delta="Loading" tone="flat" />
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <KpiCard flat label="Leilo dollars" value="—" delta="Loading" tone="flat" />
        <KpiCard flat label="Competitor-set dollars" value="—" delta="Loading" tone="flat" />
        <KpiCard flat label="Rows held out" value="—" delta="Loading" tone="flat" />
      </div>
    </div>
  );
}