import Link from "next/link";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { DcSupplyChart } from "@/components/supply/dc-supply-chart";
import { DcSupplyTable } from "@/components/supply/dc-supply-table";
import { TableCsv } from "@/components/table-csv";
import type { DcSupplyResult } from "@/lib/supply/dc-supply-load";
import type { DcSkuRow, DcSupplyReport } from "@/lib/supply/dc-supply";
import { formatDcWeeks, formatShortDay, formatWeekly } from "@/lib/supply/dc-supply-format";
import { DC_SUPPLY_TIPS } from "@/lib/supply/dc-supply-tips";

/** "Weeks of supply by DC" chart and the DC × SKU table, under the KEHE DC stock status chart. */
export function DcSupplyPanels({ result }: { result: DcSupplyResult }) {
  if (result.state === "no-database") return null;
  if (result.state === "error") {
    return (
      <Panel variant="refined" title="Weeks of supply by DC" infoTip={DC_SUPPLY_TIPS.panel}>
        <p className="text-sm text-hibiscus">{result.message}</p>
      </Panel>
    );
  }
  const report = result.data;
  if (report.rows.length === 0) {
    return (
      <Panel variant="refined" title="Weeks of supply by DC" infoTip={DC_SUPPLY_TIPS.panel}>
        <p className="text-sm text-muted">No stock report history yet. The daily stock job saves each KEHE report.</p>
      </Panel>
    );
  }
  return (
    <>
      <Panel
        variant="refined"
        title="Weeks of supply by DC"
        infoTip={`${DC_SUPPLY_TIPS.panel} ${DC_SUPPLY_TIPS.chart}`}
        action={<HistoryBadge report={report} />}
      >
        <HistoryNote report={report} />
        <div className="mt-3">
          <DcSupplyChart report={report} />
        </div>
      </Panel>
      <Panel
        variant="refined"
        title="Weeks of supply by DC and SKU"
        infoTip={`${DC_SUPPLY_TIPS.table} ${DC_SUPPLY_TIPS.weekly}`}
        csv={<TableCsv title="KEHE weeks of supply by DC and SKU" />}
      >
        <DcSupplyTable rows={report.rows} historyStart={report.historyStart} />
      </Panel>
    </>
  );
}

function HistoryBadge({ report }: { report: DcSupplyReport }) {
  return <span className="badge badge-neutral">{report.latestDate ? `Stock ${formatShortDay(report.latestDate)}` : "No report"}</span>;
}

function HistoryNote({ report }: { report: DcSupplyReport }) {
  const skipped = report.intervals.skippedNegative + report.intervals.skippedUnexplained;
  return (
    <p className="text-sm text-muted">
      {report.reportDates.length} KEHE stock reports, {formatShortDay(report.historyStart)} to {formatShortDay(report.latestDate)}.{" "}
      {report.intervals.valid.toLocaleString("en-US")} measured intervals between reports (units received from matched KEHE PO
      deliveries) and {report.intervals.estimated.toLocaleString("en-US")} estimated (the HubSpot POs do not explain the change in
      On PO); {skipped.toLocaleString("en-US")} skipped (no usable numbers, or no measured interval within{" "}
      28 days to take a rate from).
      {report.missingDays.length ? ` No report for ${report.missingDays.map(formatShortDay).join(", ")}; skipped.` : ""}
    </p>
  );
}

/** At the top of Stock Status, only when some DC × SKU row has had No movement for 90+ days. */
export function DiscontinuationRiskList({ result }: { result: DcSupplyResult }) {
  if (result.state !== "ready") return null;
  const rows = result.data.rows.filter((row) => row.flags.includes("discontinuation"));
  if (rows.length === 0) return null;
  return (
    <Panel title="At risk of KEHE discontinuation" infoTip={DC_SUPPLY_TIPS.risk}>
      <ul className="flex flex-col divide-y divide-line/60 text-sm">
        {rows.map((row) => (
          <li key={`${row.dcCode}-${row.upc}`} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
            <span className="text-heading">
              {row.dcLabel} · {row.sku}
            </span>
            <span className="text-muted">
              {row.onHand.toLocaleString("en-US")} on hand · No movement {row.streak?.atLeast ? "since at least" : "since"}{" "}
              {formatShortDay(row.streak?.since ?? null)} ({row.streak?.days} days)
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

/** The KEHE page's weeks-of-supply summary: lowest DC × SKU rows and the No movement count. */
export function DcSupplySummary({ result, limit = 5 }: { result: DcSupplyResult; limit?: number }) {
  if (result.state !== "ready" || result.data.rows.length === 0) return null;
  const report = result.data;
  // A DC × SKU with nothing on hand and nothing moving is not carried there in practice; it would only fill the list.
  const lowest = report.rows
    .filter((row) => typeof row.arkWeeksOnHand === "number" && (row.onHand > 0 || (row.weekly ?? 0) > 0))
    .slice(0, limit);
  const still = report.rows.filter((row) => row.flags.includes("no-movement")).length;
  const atRisk = report.rows.filter((row) => row.flags.includes("discontinuation")).length;
  return (
    <Panel
      variant="refined"
      title="KEHE weeks of supply by DC"
      infoTip={DC_SUPPLY_TIPS.summary}
      action={<span className="badge badge-neutral">Stock {formatShortDay(report.latestDate)}</span>}
    >
      <div className="flex flex-col gap-3">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted">
          <span>
            <span className="font-semibold text-heading">{still}</span> DC × SKU rows show No movement
          </span>
          {atRisk ? (
            <span className="text-hibiscus">
              <span className="font-semibold">{atRisk}</span> at risk of KEHE discontinuation
            </span>
          ) : null}
          <Link href="/stock-status" className="text-warm underline">
            All DCs on Stock Status
          </Link>
        </p>
        <ul className="flex flex-col divide-y divide-line/60 text-sm">
          {lowest.map((row) => (
            <SummaryRow key={`${row.dcCode}-${row.upc}`} row={row} />
          ))}
        </ul>
      </div>
    </Panel>
  );
}

function SummaryRow({ row }: { row: DcSkuRow }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-2 py-2">
      <span className="min-w-0 text-heading">
        {row.dcLabel} · {row.sku}
      </span>
      <span className="flex items-center gap-2 text-xs text-muted">
        <span className="tabular-nums">
          {row.onHand.toLocaleString("en-US")} on hand · {formatWeekly(row.weekly)} units a week
        </span>
        <span className={`badge tabular-nums ${row.level === "red" ? "badge-bad" : row.level === "amber" ? "badge-warning" : "badge-neutral"}`}>
          {formatDcWeeks(row.arkWeeksOnHand)}
        </span>
        <span className="inline-flex items-center gap-1">
          {row.confidence}
          <InfoTip text={DC_SUPPLY_TIPS.confidence} ariaLabel="About confidence" />
        </span>
      </span>
    </li>
  );
}
