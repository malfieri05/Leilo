import Link from "next/link";
import { KeheFillSection } from "@/components/kehe-fill-section";
import { KeheStockPanel } from "@/components/kehe-stock-panel";
import { Panel } from "@/components/panel";
import { FILL_STOCK_TIP } from "@/lib/sales-card-info";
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
        afterWeeklyFill={
          <Panel
            variant="refined"
            title="KEHE DC stock status"
            infoTip={FILL_STOCK_TIP}
            action={
              <span className="flex flex-col items-end gap-1">
                <span className="rounded-full bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">
                  {report.stockSyncedAt ? `Latest pull · ${when(report.stockSyncedAt)}` : "No pull yet"}
                </span>
                <a
                  href={report.stockRawUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-xs font-medium text-warm underline"
                >
                  link to raw data
                </a>
              </span>
            }
          >
            {report.stock.length === 0 ? (
              <p className="text-sm text-muted">
                No stock snapshot yet. Sync the KEHE stock Drive folder on Data Sources, or import a Stock Status CSV.
              </p>
            ) : (
              <KeheStockPanel cells={report.stock} history={report.stockHistory} />
            )}
          </Panel>
        }
      />
    </div>
  );
}

function when(value: string | null) {
  if (!value) return "not imported";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
