import Link from "next/link";
import { KeheFillSection } from "@/components/kehe-fill-section";
import { KeheStockChart } from "@/components/kehe-stock-chart";
import { KeheStockGrid, KeheStockLegend } from "@/components/kehe-stock-grid";
import { Panel } from "@/components/panel";
import { ScrollRegion } from "@/components/scroll-region";
import type { KeheOverview } from "@/lib/sources/kehe-overview";
import type { ResolvedPeriod, SalesQuery } from "@/lib/sources/sales-overview-model";

export function KeheFillInventoryView({
  report,
  period,
  query,
}: {
  report: Extract<KeheOverview, { state: "ready" }>;
  period: ResolvedPeriod;
  query: SalesQuery;
}) {
  return (
    <div className="flex flex-col gap-10">
      <p className="text-sm text-muted">
        KEHE fill rate from HubSpot #K- orders. DC stock from the latest Stock Status report. HubSpot sync{" "}
        {when(report.salesSyncedAt)}. Last stock pull {when(report.stockSyncedAt)}.{" "}
        <Link href="/sources" className="font-medium text-warm underline">
          Data Sources
        </Link>
        .
      </p>

      <KeheFillSection
        fill={report.fill}
        query={query}
        period={period}
        syncedAt={report.salesSyncedAt}
        pathMode="fill-inventory"
      />

      <Panel
        variant="refined"
        title="KEHE DC stock status"
        action={report.stockSyncedAt ? `Latest pull · ${when(report.stockSyncedAt)}` : "No pull yet"}
      >
        {report.warnings.length > 0 ? (
          <ul className="mb-4 space-y-1 text-sm text-hibiscus">
            {report.warnings.map((warning) => (
              <li key={warning.code}>{warning.message}</li>
            ))}
          </ul>
        ) : null}
        {report.stock.length === 0 && report.nearMisses.length === 0 ? (
          <p className="text-sm text-muted">
            No stock snapshot yet. Sync the KEHE stock Drive folder on Data Sources, or import a Stock Status CSV.
          </p>
        ) : (
          <>
            <KeheStockChart cells={report.stock} history={report.stockHistory} />
            <KeheStockLegend />
            <p className="mb-4 text-sm text-muted">
              Each cell shows weeks on hand, weeks on purchase order, and those two combined. Color uses that combined
              total. Missing SKU at a DC shows Inactive DC.
            </p>
            <KeheStockGrid cells={report.stock} />
            {report.nearMisses.length > 0 ? (
              <div className="mt-4">
                <p className="text-sm font-semibold text-heading">Near misses ({report.nearMisses.length})</p>
                <p className="mt-1 text-sm text-muted">
                  These SKUs meet the sales-order test, but neither weeks figure is above 8, so they are not green.
                </p>
                <ScrollRegion className="mt-2">
                  <ul className="divide-y divide-line text-sm">
                    {report.nearMisses.map((cell) => (
                      <li key={`${cell.dcCode}-${cell.upc}`} className="py-2">
                        {cell.dcName} · {cell.description || cell.upc}
                      </li>
                    ))}
                  </ul>
                </ScrollRegion>
              </div>
            ) : null}
          </>
        )}
      </Panel>
    </div>
  );
}

function when(value: string | null) {
  if (!value) return "not imported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
