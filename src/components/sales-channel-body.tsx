import { Suspense } from "react";
import { DirectHeroView, DirectRestView } from "@/components/direct-view";
import { DsdHeroView, DsdIntakeSection, DsdRestView, DsdTerritoryBlock } from "@/components/dsd-view";
import { KeheHeroView, KeheRestView } from "@/components/kehe-view";
import { DcSupplySummary } from "@/components/supply/dc-supply-section";
import { Panel } from "@/components/panel";
import {
  SalesOverviewBelowView,
  SalesOverviewHeroView,
  SalesOverviewTrendsView,
  compareLabel,
} from "@/components/sales-overview-view";
import { UnfiHeroView, UnfiRestView } from "@/components/unfi-view";
import { GrowthCharts, StateSalesPanel } from "@/components/charts/charts-section";
import { CohortChart } from "@/components/charts/cohort-chart";
import { VelocitySection } from "@/components/velocity/velocity-section";
import { chartScope, loadCharts } from "@/lib/charts/load";
import { loadVelocity, velocityScope } from "@/lib/pods/velocity";
import { loadDirectHero, loadDirectRest } from "@/lib/sources/direct-overview";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { loadDsdHero, loadDsdRest } from "@/lib/sources/dsd-overview";
import { loadKeheSalesHero, loadKeheSalesRest } from "@/lib/sources/kehe-overview";
import { loadDcSupply } from "@/lib/supply/dc-supply-load";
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
  const band = { query, period, today, partner };
  // Top to bottom: the channel's own tiles (and on DSD its territory map), growth, every other section, the cohort
  // chart, velocity, and on DSD the partner intake table. The growth, state map and cohort parts share one cached load.
  return (
    <div className="flex flex-col gap-10">
      <Suspense fallback={<BandPlaceholder rows={4} reserve={HERO_HEIGHT[query.channel]} />}>
        <ChannelHero query={query} period={period} today={today} partner={partner} storeId={storeId} />
      </Suspense>
      {query.channel === "dsd" ? (
        <Suspense fallback={<BandPlaceholder rows={1} reserve="min-h-[940px] md:min-h-[500px]" />}>
          <DsdTerritory />
        </Suspense>
      ) : null}
      {query.channel === "kehe" ? (
        <Suspense fallback={<BandPlaceholder rows={1} reserve="min-h-[600px] md:min-h-[320px]" />}>
          <KeheDcSupply today={today} />
        </Suspense>
      ) : null}
      <Suspense fallback={<BandPlaceholder rows={2} reserve={GROWTH_HEIGHT[query.channel]} />}>
        <ChartsBand {...band} part="growth" />
      </Suspense>
      {query.channel === "all" ? (
        <Suspense fallback={<BandPlaceholder rows={2} />}>
          <OverviewTrends query={query} period={period} today={today} />
        </Suspense>
      ) : null}
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <ChartsBand {...band} part="states" />
      </Suspense>
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <ChannelRest query={query} period={period} today={today} partner={partner} />
      </Suspense>
      <Suspense fallback={<BandPlaceholder rows={1} />}>
        <ChartsBand {...band} part="cohorts" />
      </Suspense>
      <Suspense fallback={<BandPlaceholder rows={2} />}>
        <VelocityBand query={query} period={period} today={today} partner={partner} />
      </Suspense>
      {query.channel === "dsd" ? <DsdIntakeSection /> : null}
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
    if (report.state !== "ready") return <DataNotice title="DSD" report={report} />;
    return <DsdHeroView report={report} period={period} region={query.region} partner={partner} />;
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

/**
 * One part of the charts load: growth (new vs lost locations, POD growth), the state map, or the cohort chart. All three
 * read the same cached loadCharts result. Only the growth part reports a failed load, so it shows once.
 */
async function ChartsBand({
  query,
  period,
  today,
  partner,
  part,
}: {
  query: SalesQuery;
  period: ResolvedPeriod;
  today: string;
  partner: string | null;
  part: "growth" | "states" | "cohorts";
}) {
  const scope = chartScope({ region: query.region, channel: query.channel, partner, period, today });
  const [report, territory] = await Promise.all([
    loadCharts(scope),
    part === "states" && query.channel === "dsd" ? loadDsdTerritoryMap() : null,
  ]);
  if (report.state !== "ready") return part === "growth" ? <DataNotice title="Growth" report={report} /> : null;
  if (part === "growth") return <GrowthCharts data={report.data} scope={scope} periodLabel={period.label} />;
  // No paid store orders up to the end of the period: the Growth band says so, and these two stay away.
  if (!report.data.flow.length) return null;
  if (part === "cohorts") {
    const through = query.channel === "all" ? "" : ` through ${CHANNEL_NAMES[query.channel]}`;
    return (
      <CohortChart data={report.data.cohorts} periodLabel={period.label} emptyMessage={`No paid store orders${through} in this period.`} />
    );
  }
  const territories = (territory?.state === "ready" ? territory.partners : [])
    .filter((item) => !partner || item.slug === partner)
    .filter((item) => item.states.length || item.counties.length || item.metros.length)
    .map(({ id, name, color, states, counties, metros }) => ({ id, name, color, states, counties, metros }));
  return <StateSalesPanel data={report.data} scope={scope} periodLabel={period.label} territories={territories} />;
}

const CHANNEL_NAMES = { direct: "Direct", dsd: "DSD", kehe: "KEHE", unfi: "UNFI" } as const;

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
      <SalesOverviewBelowView query={query} period={period} today={today} below={report} />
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

/** KEHE's weeks of supply by DC: the lowest DC × SKU rows and the No movement count, from Stock Status. */
async function KeheDcSupply({ today }: { today: string }) {
  const result = await loadDcSupply(new Date(`${today}T12:00:00Z`));
  return <DcSupplySummary result={result} />;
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

/**
 * About the height each band has once loaded (measured Dec 26 at 390, 1024 and 1440 px wide), a little under it. Bands
 * load in any order, so a short placeholder above a band that has loaded would push it down the screen when it fills in
 * (Sales overview scored 0.41 layout shift on a first visit). Tailwind needs the class names written out in full.
 */
const HERO_HEIGHT: Record<SalesQuery["channel"], string> = {
  all: "min-h-[2500px] md:min-h-[1800px] xl:min-h-[1700px]",
  direct: "min-h-[1450px] md:min-h-[900px]",
  dsd: "min-h-[1350px] md:min-h-[800px]",
  kehe: "min-h-[1450px] md:min-h-[900px]",
  unfi: "min-h-[1500px] md:min-h-[980px]",
};

const GROWTH_HEIGHT: Record<SalesQuery["channel"], string> = {
  all: "min-h-[1600px] md:min-h-[1000px]",
  direct: "min-h-[1600px] md:min-h-[1000px]",
  dsd: "min-h-[1600px] md:min-h-[1000px]",
  kehe: "min-h-[1600px] md:min-h-[1000px]",
  unfi: "min-h-[240px]",
};

function BandPlaceholder({ rows, reserve = "" }: { rows: number; reserve?: string }) {
  return (
    <div className={reserve} aria-hidden>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: rows }, (_, index) => (
          <div key={index} className="ark-surface h-28 animate-pulse bg-paper/80" />
        ))}
      </div>
    </div>
  );
}

export { compareLabel };
