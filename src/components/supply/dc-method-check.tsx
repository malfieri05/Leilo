import { Panel } from "@/components/panel";
import { TableCsv } from "@/components/table-csv";
import type { DcSupplyResult } from "@/lib/supply/dc-supply-load";
import { formatShortDay, formatSignedShare } from "@/lib/supply/dc-supply-format";
import { DC_SUPPLY_TIPS } from "@/lib/supply/dc-supply-tips";
import { percentDifference, type MethodCheck } from "@/lib/supply/method-check";

/** The method check panel on Stock Status, from the DC weeks-of-supply loader. */
export function MethodCheckFor({ result }: { result: DcSupplyResult }) {
  if (result.state !== "ready" || result.data.rows.length === 0) return null;
  return <MethodCheckPanel check={result.data.methodCheck} />;
}

/** ARK's network estimate against KEHE units shipped to stores, overall and per SKU. */
export function MethodCheckPanel({ check }: { check: MethodCheck }) {
  return (
    <Panel variant="refined" title="Method check" infoTip={DC_SUPPLY_TIPS.method} csv={<TableCsv title="KEHE weeks of supply method check" />}>
      {check.weeks.length === 0 ? (
        <p className="text-sm text-muted">
          No sales week is fully covered by both the stock history and the KEHE sales loaded yet
          {check.salesThrough ? ` (KEHE sales through ${formatShortDay(check.salesThrough)})` : ""}.
        </p>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            Sales {check.weeks.length === 1 ? "week" : "weeks"} ending {check.weeks.map((week) => formatShortDay(week.weekEnding)).join(", ")}: units out
            across all KEHE DCs. KEHE sales are loaded through {formatShortDay(check.salesThrough)}.
          </p>
          <div className="overflow-x-auto">
            <table className="data-table w-full text-left text-sm">
              <thead>
                <tr>
                  <th scope="col">SKU</th>
                  <th scope="col" className="text-right">
                    ARK estimate
                  </th>
                  <th scope="col" className="text-right">
                    Actual
                    <span className="hidden sm:inline"> shipped to stores</span>
                  </th>
                  <th scope="col" className="text-right">
                    <span className="sm:hidden">% diff.</span>
                    <span className="hidden sm:inline">% difference</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="font-semibold text-heading">
                  <td>All SKUs</td>
                  <td className="text-right tabular-nums">{Math.round(check.ark).toLocaleString("en-US")}</td>
                  <td className="text-right tabular-nums">{Math.round(check.actual).toLocaleString("en-US")}</td>
                  <td className="text-right tabular-nums">{formatSignedShare(percentDifference(check.ark, check.actual))}</td>
                </tr>
                {check.bySku.map((row) => (
                  <tr key={row.upc}>
                    <td>{row.sku}</td>
                    <td className="text-right tabular-nums">{Math.round(row.ark).toLocaleString("en-US")}</td>
                    <td className="text-right tabular-nums">{Math.round(row.actual).toLocaleString("en-US")}</td>
                    <td className="text-right tabular-nums">{formatSignedShare(percentDifference(row.ark, row.actual))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Panel>
  );
}
