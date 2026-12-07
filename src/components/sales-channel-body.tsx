import { DsdPartnerFilter } from "@/components/dsd-partner-filter";
import { DirectView } from "@/components/direct-view";
import { DsdView } from "@/components/dsd-view";
import { KeheView } from "@/components/kehe-view";
import { Panel } from "@/components/panel";
import { SalesOverviewView, compareLabel } from "@/components/sales-overview-view";
import { UnfiView } from "@/components/unfi-view";
import { loadDirectOverview } from "@/lib/sources/direct-overview";
import { DSD_PARTNERS } from "@/lib/sources/dsd/partners";
import { loadDsdTerritoryMap } from "@/lib/dsd-territory-map-load";
import { loadDsdOverview } from "@/lib/sources/dsd-overview";
import { loadKeheOverview } from "@/lib/sources/kehe-overview";
import { loadSalesOverview } from "@/lib/sources/sales-overview";
import type { ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";
import { loadUnfiOverview } from "@/lib/sources/unfi-overview";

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
  if (query.channel === "all") {
    const report = await loadSalesOverview(query, period, today);
    if (report.state === "no-database") {
      return (
        <Panel title="Sales Overview">
          <p className="text-sm text-muted">The database is not connected.</p>
        </Panel>
      );
    }
    if (report.state === "error") {
      return (
        <Panel title="Sales Overview">
          <p className="text-sm text-hibiscus">{report.message}</p>
        </Panel>
      );
    }
    return <SalesOverviewView query={query} period={period} report={report} />;
  }

  if (query.channel === "direct") {
    const report = await loadDirectOverview(query.region, period, today);
    if (report.state === "no-database") {
      return (
        <Panel title="Direct">
          <p className="text-sm text-muted">The database is not connected.</p>
        </Panel>
      );
    }
    if (report.state === "error") {
      return (
        <Panel title="Direct">
          <p className="text-sm text-hibiscus">{report.message}</p>
        </Panel>
      );
    }
    return <DirectView report={report} period={period} />;
  }

  if (query.channel === "kehe") {
    const report = await loadKeheOverview(query.region, period, today, storeId);
    if (report.state === "no-database") {
      return (
        <Panel title="KEHE">
          <p className="text-sm text-muted">The database is not connected.</p>
        </Panel>
      );
    }
    if (report.state === "error") {
      return (
        <Panel title="KEHE">
          <p className="text-sm text-hibiscus">{report.message}</p>
        </Panel>
      );
    }
    return <KeheView report={report} period={period} region={query.region} query={query} />;
  }

  if (query.channel === "dsd") {
    const [report, territory] = await Promise.all([
      loadDsdOverview(query.region, period, partner),
      loadDsdTerritoryMap(),
    ]);
    const options =
      report.state === "ready" ? report.knownPartners : DSD_PARTNERS.map((item) => ({ slug: item.slug, label: item.label }));
    return (
      <>
        <DsdPartnerFilter query={query} options={options} />
        {report.state === "no-database" ? (
          <Panel title="DSD">
            <p className="text-sm text-muted">The database is not connected.</p>
          </Panel>
        ) : null}
        {report.state === "error" ? (
          <Panel title="DSD">
            <p className="text-sm text-hibiscus">{report.message}</p>
          </Panel>
        ) : null}
        {report.state === "ready" ? (
          <DsdView report={report} period={period} region={query.region} partner={partner} territory={territory} />
        ) : null}
      </>
    );
  }

  const report = await loadUnfiOverview(query.region, period, today);
  if (report.state === "no-database") {
    return (
      <Panel title="UNFI">
        <p className="text-sm text-muted">The database is not connected.</p>
      </Panel>
    );
  }
  if (report.state === "error") {
    return (
      <Panel title="UNFI">
        <p className="text-sm text-hibiscus">{report.message}</p>
      </Panel>
    );
  }
  return <UnfiView report={report} period={period} region={query.region} />;
}

export { compareLabel };