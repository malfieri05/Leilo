import Link from "next/link";
import { formatMoney as money } from "@/lib/format/money";
import { KpiCard } from "@/components/kpi-card";
import { Panel } from "@/components/panel";
import { SalesSection } from "@/components/sales-section";
import { ScrollRegion } from "@/components/scroll-region";
import { coverageKey, type SpinsComparisonRow, type SpinsOverview, type SpinsTableRow } from "@/lib/sources/spins-overview";
import {
  reportLabel,
  SPINS_PERIOD_WEEKS,
  SPINS_REPORT_KINDS,
  spinsQueryString,
  type SpinsQuery,
  type SpinsReportKind,
} from "@/lib/sources/spins-model";

export function SpinsView({
  report,
  query,
  apiConfigured,
  driveConfigured,
}: {
  report: Extract<SpinsOverview, { state: "ready" }>;
  query: SpinsQuery;
  apiConfigured: boolean;
  driveConfigured: boolean;
}) {
  const leilo = report.comparison.find((row) => row.leilo);
  const leiloPct = leilo?.dollarsPct ?? null;

  return (
    <div className="flex flex-col gap-10">
      <p className="rounded-xl border border-sky/25 bg-sky/8 px-4 py-3 text-sm leading-relaxed text-ink">
        {report.release ? (
          <>
            Viewing the {report.release.label} drop for {reportLabel(query.report)}, {query.weeks} weeks.
            {report.release.syncedAt ? ` Synced ${when(report.release.syncedAt)}.` : ""}
          </>
        ) : (
          "No file is stored for this report and window."
        )}{" "}
        {driveConfigured ? null : apiConfigured ? (
          "Data Access API credentials are set."
        ) : (
          <>
            Upload extracts on{" "}
            <Link href="/sources" className="font-medium text-heading underline">
              Sources
            </Link>
            , or connect the SPINS Data Drive folder with the service account.
          </>
        )}
      </p>

      <SalesSection
        id="scan-dollars"
        title="Scan dollars"
        symbol="scan-dollars"
        description="Included rows in this drop. Leilo 4-packs and any item under $2,000 stay out of these totals."
      >
        <div className="ark-surface ark-surface-flat sales-content-chrome-all rounded-2xl p-4 sm:p-5">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3">
            <h3 className="font-display text-lg text-heading">Summary</h3>
            <span className="rounded-full bg-sky/15 px-2.5 py-0.5 text-xs font-medium text-sky">
              {reportLabel(query.report)}, {query.weeks} weeks
            </span>
          </div>
          <KpiCard
            variant="hero"
            flat
            accent="all"
            label="In-view dollars"
            value={money(report.summary.inViewDollars)}
            delta={`${count(report.summary.inViewUnits)} units`}
            tone="flat"
          />
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            <KpiCard
              flat
              label="Leilo dollars"
              value={money(report.summary.leiloDollars)}
              delta={leiloPct == null ? reportLabel(query.report) : measurePercent(leiloPct)}
              tone={tone(leiloPct)}
            />
            <KpiCard
              flat
              label="Competitor-set dollars"
              value={money(report.summary.competitorDollars)}
              delta="Listed brands only"
              tone="flat"
            />
            <KpiCard
              flat
              label="Rows held out"
              value={count(report.summary.heldOut)}
              delta="4-packs and under $2,000"
              tone="flat"
            />
          </div>
        </div>
      </SalesSection>

      <SalesSection
        id="release-coverage"
        title="Release coverage"
        symbol="coverage"
        description="Yes means that report and window has included rows. Choose a cell to open it."
      >
        <Panel title="Extracts" action="12 extracts" variant="refined">
          <div className="overflow-x-auto">
            <table className="sales-table w-full text-center text-sm">
              <thead>
                <tr>
                  <th className="pb-2">Report</th>
                  {SPINS_PERIOD_WEEKS.map((weeks) => (
                    <th key={weeks} className="pb-2 text-center">
                      {weeks}w
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {SPINS_REPORT_KINDS.map((kind) => (
                  <tr key={kind}>
                    <td className="font-medium text-heading">{reportLabel(kind)}</td>
                    {SPINS_PERIOD_WEEKS.map((weeks) => {
                      const covered = report.coverage[coverageKey(kind, weeks)];
                      const active = query.report === kind && query.weeks === weeks;
                      return (
                        <td key={weeks} className="text-center">
                          <Link
                            href={`/spins${spinsQueryString(query, { report: kind, weeks, dump: null })}`}
                            aria-current={active ? "page" : undefined}
                            aria-label={`${reportLabel(kind)}, ${weeks} weeks, ${covered ? "loaded" : "empty"}`}
                            className={`inline-flex min-w-10 items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold ${
                              active
                                ? "bg-sky/15 text-sky"
                                : covered
                                  ? "text-up hover:bg-[#2f6b4f]/10"
                                  : "text-muted hover:bg-heading/[0.04]"
                            }`}
                          >
                            {covered ? "Yes" : "—"}
                          </Link>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </SalesSection>

      <SalesSection
        id="competitor-comparison"
        title="Competitor comparison"
        symbol="comparison"
        description="Leilo against the ARK Brain competitor list. Change columns come from this drop."
      >
        <Panel title="Brands" action={`${query.weeks} weeks`} variant="refined">
          <ComparisonTable rows={report.comparison} />
        </Panel>
      </SalesSection>

      <SalesSection id="rank-table" title={reportLabel(query.report)} symbol="rows">
        <Panel
          title="Rows"
          action={query.scope === "all" ? "All brands in view" : "Leilo and competitors"}
          variant="refined"
        >
          <DataTable reportKind={query.report} rows={report.rows} />
        </Panel>
      </SalesSection>
    </div>
  );
}

function ComparisonTable({ rows }: { rows: SpinsComparisonRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Upload a report to compare brands.</p>;
  return (
    <ScrollRegion tall>
      <table className="sales-table w-full min-w-[960px] text-center text-sm">
        <thead>
          <tr>
            <th className="pb-2">Brand</th>
            <th className="pb-2 text-center">Dollars</th>
            <th className="pb-2 text-center">Dollars chg</th>
            <th className="pb-2 text-center">Dollars % chg</th>
            <th className="pb-2 text-center">Units</th>
            <th className="pb-2 text-center">TDP % chg</th>
            <th className="pb-2 text-center">Stores selling</th>
            <th className="pb-2 text-center">Stores selling chg</th>
            <th className="pb-2 text-center">Dollars/TDP</th>
            <th className="pb-2 text-center">$/S/W/Item</th>
            <th className="pb-2 text-center">U/S/W/Item</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.brand} className={row.leilo ? "bg-sky/[0.07]" : undefined}>
              <td className="font-medium text-heading">{row.brand}</td>
              <td className="tabular text-center text-ink">{money(row.dollars)}</td>
              <td className={`tabular text-center ${signedClass(row.dollarsChange)}`}>{measureMoney(row.dollarsChange)}</td>
              <td className={`tabular text-center ${signedClass(row.dollarsPct)}`}>{measurePercent(row.dollarsPct)}</td>
              <td className="tabular text-center text-heading">{count(row.units)}</td>
              <td className={`tabular text-center ${signedClass(row.tdpPct)}`}>{measurePercent(row.tdpPct)}</td>
              <td className="tabular text-center text-heading">{measureCount(row.storesSelling)}</td>
              <td className={`tabular text-center ${signedClass(row.storesSellingChange)}`}>
                {measureCount(row.storesSellingChange)}
              </td>
              <td className="tabular text-center text-heading">{measureMoney(row.dollarsPerTdp)}</td>
              <td className="tabular text-center text-heading">{measureMoney(row.dollarsPerStoreWeekItem)}</td>
              <td className="tabular text-center text-muted">{measureCount(row.unitsPerStoreWeekItem)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function DataTable({ reportKind, rows }: { reportKind: SpinsReportKind; rows: SpinsTableRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted">Nothing in view for this report, dump, and window.</p>;
  return (
    <ScrollRegion tall>
      <table className="sales-table w-full text-center text-sm">
        <thead>
          <tr>
            {reportKind !== "brand-rank" ? <th className="pb-2">Item</th> : null}
            <th className="pb-2">Brand</th>
            {reportKind === "sprouts-matrix" ? <th className="pb-2">Retailer</th> : null}
            <th className="pb-2 text-center">Dollars</th>
            <th className="pb-2 text-center">Units</th>
            <th className="pb-2 text-center">Rank</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row.brand}-${row.itemLabel}-${row.retailer}-${index}`}>
              {reportKind !== "brand-rank" ? <td className="text-heading">{row.itemLabel || "—"}</td> : null}
              <td className="font-medium text-heading">{row.brand || "—"}</td>
              {reportKind === "sprouts-matrix" ? <td className="text-muted">{row.retailer || "—"}</td> : null}
              <td className="tabular text-center text-ink">{money(row.dollars)}</td>
              <td className="tabular text-center text-muted">{count(row.units)}</td>
              <td className="tabular text-center text-muted">{row.rank ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function tone(value: number | null): "up" | "down" | "flat" {
  if (value == null || value === 0) return "flat";
  return value > 0 ? "up" : "down";
}

function signedClass(value: number | null) {
  if (value == null || value === 0) return "text-muted";
  return value > 0 ? "text-up" : "text-hibiscus";
}

function measureMoney(value: number | null) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function measurePercent(value: number | null) {
  if (value == null) return "—";
  const rounded = Math.round(value * 10) / 10;
  const sign = rounded > 0 ? "+" : "";
  return `${sign}${rounded}%`;
}

function measureCount(value: number | null) {
  if (value == null) return "—";
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 }).format(value);
}

function count(value: number) {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(value);
}

function when(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
