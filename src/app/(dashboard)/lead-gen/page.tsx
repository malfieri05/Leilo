import { Suspense } from "react";
import { connection } from "next/server";
import type { Metadata } from "next";
import { LeadFinderSection } from "@/components/lead-finder/lead-finder-section";
import { KpiCard } from "@/components/kpi-card";
import { LeadsChrome, LeadsChromeLive } from "@/components/leads-chrome";
import { LeadsView } from "@/components/leads-view";
import { Panel } from "@/components/panel";
import { ResultsFade } from "@/components/results-fade";
import { listAccounts } from "@/lib/sources/accounts";
import { loadCompetitorDoors, loadLeads } from "@/lib/sources/leads-overview";
import { parseSalesQuery, type ResolvedPeriod, type SalesQuery } from "@/lib/sources/sales-overview-model";

export const metadata: Metadata = { title: "Lead Gen" };

/** A report over a large state can take longer than the default limit. */
export const maxDuration = 300;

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

export default function LeadsPage({ searchParams }: PageProps<"/lead-gen">) {
  return (
    <>
      <Suspense fallback={<LeadsChrome query={chromeFallbackQuery} periodLabel="Year to date" compareLabel={null} />}>
        <LeadsChromeLive />
      </Suspense>
      <Suspense fallback={<LeadFinderFallback />}>
        <LeadFinderSection />
      </Suspense>
      <ResultsFade>
        <Suspense fallback={<LeadsFallback />}>
          <LeadsResults searchParams={searchParams} />
        </Suspense>
      </ResultsFade>
    </>
  );
}

function LeadFinderFallback() {
  return (
    <Panel title="Find New Leads" className="mb-6" csv={false}>
      <div className="min-h-[19rem] text-sm text-muted">Loading</div>
    </Panel>
  );
}

async function LeadsResults({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const raw = await searchParams;
  const parsed = parseSalesQuery(raw);
  const doorFilters = {
    competitor: one(raw.competitor),
    state: one(raw.leadState),
    industry: one(raw.leadIndustry),
  };
  return <LeadsBody query={parsed.query} period={parsed.period} doorFilters={doorFilters} />;
}

async function LeadsBody({
  query,
  period,
  doorFilters,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  doorFilters: { competitor: string; state: string; industry: string };
}) {
  const [report, prospects, doors] = await Promise.all([
    loadLeads(query.region, period),
    listAccounts({ prospects: true, limit: 50 }),
    loadCompetitorDoors(doorFilters),
  ]);
  if (report.state === "no-database") {
    return (
      <Panel title="Database">
        <p className="text-sm text-muted">Add DATABASE_URL to load lead lists.</p>
      </Panel>
    );
  }
  if (report.state === "error") {
    return (
      <Panel title="Could not load leads">
        <p className="text-sm text-muted">{report.message}</p>
      </Panel>
    );
  }
  return <LeadsView report={report} prospects={prospects} period={period} doors={doors} doorFilters={doorFilters} query={query} />;
}

function one(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

function LeadsFallback() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
      <KpiCard label="At Risk" value="—" delta="Loading" tone="flat" />
      <KpiCard label="Past" value="—" delta="Loading" tone="flat" />
      <KpiCard label="Shipper" value="—" delta="Loading" tone="flat" />
      <KpiCard label="Upsell" value="—" delta="Loading" tone="flat" />
    </div>
  );
}