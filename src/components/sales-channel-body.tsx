import { Suspense } from "react";
import { DsdPartnerFilter } from "@/components/dsd-partner-filter";
import { DirectHeroView, DirectRestView } from "@/components/direct-view";
import { DsdHeroView, DsdRestView, DsdTerritoryBlock } from "@/components/dsd-view";
import { KeheHeroView, KeheRestView } from "@/components/kehe-view";
import { Panel } from "@/components/panel";
import {
  SalesOverviewBelowView,
  SalesOverviewHeroView,
  SalesOverviewTrendsView,
  compareLabel,
} from "@/components/sales-overview-view";
import { UnfiHeroView, UnfiRestView } from "@/components/unfi-view";
import { ChartsSection } from "@/components/charts/charts-section";
import { CohortChart } from "@/components/charts/cohort-chart";
import { VelocitySection } from "@/components/velocity/velocity-section";
import { chartScope, loadCharts } from "@/lib/charts/load";
import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { loadDirectHero, loadDirectRest } from "@/lib/sources/direct-overview";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { loadDsdHero, loadDsdRest } from "@/lib/sources/dsd-overview";
import { loadKeheSalesHero, loadKeheSalesRest } from "@/lib/sources/kehe-overview";
import {
  loadSalesOverviewBelow,
  loadSalesOverviewHero,
  loadSalesOverviewTrends,
} from "@/lib/sources/sales-overview";
import type { ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import { loadUnfiHero, loadUnfiRest } from "@/lib/sources/unfi-overview";

export async function SalesChannelBody({
  query,
  period,
  today,
  partner,
  storeId = null,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
  storeId?: string | null;
}) {
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={<BandPlaceholder rows={4} />}>
        <ChannelHero query={query} period={period} today={today} partner={partner} storeId={storeId} />
      </Suspense>
      {query.channel === "dsd" ? (
        <Suspense fallback={<BandPlaceholder rows={1} />}>
          <DsdTerritory />
        </Suspense>
      ) : null}
      {query.channel === "all" ? (
        <Suspense fallback={<BandPlaceholder rows={2} />}>
          <OverviewTrends query={query} period={period} today={today} />
        </Suspense>
      ) : null}
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <VelocityBand query={query} period={period} today={today} partner={partner} />
      </Suspense>
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <ChartsBand query={query} period={period} today={today} partner={partner} />
      </Suspense>
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <ChannelRest query={query} period={period} today={today} partner={partner} />
      </Suspense>
    </div>
  );
}

async function ChannelHero({
  query,
  period,
  today,
  partner,
  storeId,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
  storeId: string | null;
}) {
  if (query.channel === "all") {
    const report = await loadSalesOverviewHero(query, period, today);
    if (report.state !== "ready") return <DataNotice title="Sales Overview" report={report} />;
    return <SalesOverviewHeroView query={query} period={period} hero={report} trend={report.sparkline} />;
  }
  if (query.channel === "direct") {
    const report = await loadDirectHero(query.region, period, today);
    if (report.state !== "ready") return <DataNotice title="Direct" report={report} />;
    return <DirectHeroView report={report} period={period} region={query.region} today={today} />;
  }
  if (query.channel === "kehe") {
    const report = await loadKeheSalesHero(query.region, period, today, storeId);
    if (report.state !== "ready") return <DataNotice title="KEHE" report={report} />;
    return <KeheHeroView report={report} period={period} region={query.region} />;
  }
  if (query.channel === "dsd") {
    const report = await loadDsdHero(query.region, period, partner);
    const options = report.state === "ready" ? report.knownPartners : DSD_PARTNERS.map((item) => ({ slug: item.slug, label: item.label }));
    return (
      <>
        <DsdPartnerFilter query={query} options={options} />
        {report.state === "ready" ? (
          <DsdHeroView report={report} period={period} region={query.region} partner={partner} />
        ) : (
          <DataNotice title="DSD" report={report} />
        )}
      </>
    );
  }
  const report = await loadUnfiHero(query.region, period, today);
  if (report.state !== "ready") return <DataNotice title="UNFI" report={report} />;
  return <UnfiHeroView report={report} period={period} region={query.region} />;
}

async function OverviewTrends({
  query,
  period,
  today,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
}) {
  const report = await loadSalesOverviewTrends(query, period, today);
  if (report.state !== "ready") return <DataNotice title="Sales Overview" report={report} />;
  return <SalesOverviewTrendsView periodLabel={period.label} band={report} />;
}

async function VelocityBand({
  query,
  period,
  today,
  partner,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
}) {
  const report = await loadVelocity(velocityScope({ region: query.region, channel: query.channel, partner, period, today }));
  if (report.state !== "ready") return <DataNotice title="Velocity" report={report} />;
  return <VelocitySection data={report.data} channel={query.channel} periodLabel={period.label} />;
}

async function ChartsBand({
  query,
  period,
  today,
  partner,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
}) {
  const scope = chartScope({ region: query.region, channel: query.channel, partner, period, today });
  const [report, territory] = await Promise.all([loadCharts(scope), query.channel === "dsd" ? loadDsdTerritoryMap() : null]);
  if (report.state !== "ready") return <DataNotice title="Growth" report={report} />;
  const territories = (territory?.state === "ready" ? territory.partners : [])
    .filter((item) => !partner || item.slug === partner)
    .filter((item) => item.states.length || item.counties.length || item.metros.length)
    .map(({ id, name, color, states, counties, metros }) => ({ id, name, color, states, counties, metros }));
  return <ChartsSection data={report.data} scope={scope} periodLabel={period.label} territories={territories} />;
}

/** The cohort chart sits beside the retention tables on Sales overview. Same cached load as the Growth band. */
async function OverviewCohorts({ query, period, today }: { query: SalesQuery; period: ResolvedPeriod; today: string }) {
  const report = await loadCharts(chartScope({ region: query.region, channel: query.channel, period, today }));
  if (report.state !== "ready") return <DataNotice title="Revenue by first-order quarter" report={report} />;
  return <CohortChart data={report.data.cohorts} periodLabel={period.label} emptyMessage="No paid store orders in this period." />;
}

async function ChannelRest({
  query,
  period,
  today,
  partner,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
}) {
  if (query.channel === "all") {
    const report = await loadSalesOverviewBelow(query, period, today);
    if (report.state !== "ready") return <DataNotice title="Sales Overview" report={report} />;
    return (
      <SalesOverviewBelowView
        query={query}
        period={period}
        today={today}
        below={report}
        cohorts={
          <Suspense fallback={<BandPlaceholder rows={1} />}>
            <OverviewCohorts query={query} period={period} today={today} />
          </Suspense>
        }
      />
    );
  }
  if (query.channel === "direct") {
    const report = await loadDirectRest(query.region, period, today);
    if (report.state !== "ready") return <DataNotice title="Direct" report={report} />;
    return <DirectRestView report={report} period={period} />;
  }
  if (query.channel === "kehe") {
    const report = await loadKeheSalesRest(query.region, period, today);
    if (report.state !== "ready") return <DataNotice title="KEHE" report={report} />;
    return <KeheRestView report={report} period={period} />;
  }
  if (query.channel === "dsd") {
    const report = await loadDsdRest(query.region, period, partner);
    if (report.state !== "ready") return <DataNotice title="DSD" report={report} />;
    return <DsdRestView report={report} period={period} partner={partner} />;
  }
  const report = await loadUnfiRest(query.region, period);
  if (report.state !== "ready") return <DataNotice title="UNFI" report={report} />;
  return <UnfiRestView report={report} period={period} />;
}

async function DsdTerritory() {
  const territory = await loadDsdTerritoryMap();
  return <DsdTerritoryBlock territory={territory} />;
}

function DataNotice({
  title,
  report,
}: {
  title: string;
  report: { state: "no-database" } | { state: "error"; message: string };
}) {
  if (report.state === "no-database") {
    return (
      <Panel title={title}>
        <p className="text-sm text-muted">The database is not connected.</p>
      </Panel>
    );
  }
  return (
    <Panel title={title}>
      <p className="text-sm text-hibiscus">{report.message}</p>
    </Panel>
  );
}

function BandPlaceholder({ rows }: { rows: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-hidden>
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="ark-surface h-28 animate-pulse bg-paper/80" />
      ))}
    </div>
  );
}

export { compareLabel };
