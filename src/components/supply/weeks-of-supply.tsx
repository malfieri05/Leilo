import { formatCount, formatDay } from "@/components/directory/format";
import { InfoTip } from "@/components/info-tip";
import { Panel } from "@/components/panel";
import { FlavorDot } from "@/components/pod-gaps/gap-bits";
import { TableCsv } from "@/components/table-csv";
import {
  formatWeeks,
  SUPPLY_AMBER_UP_TO,
  SUPPLY_RED_UNDER,
  SUPPLY_WEEKS,
  supplyCounts,
  supplyName,
  type SupplyLevel,
  type SupplyRow,
  type SupplySnapshot,
} from "@/lib/supply/model";
import type { SupplyResult } from "@/lib/supply/load";

export const SUPPLY_TIPS = {
  panel: `Weeks of supply = units on hand at KEHE ÷ average weekly units KEHE shipped to stores over the last ${SUPPLY_WEEKS} weeks of KEHE orders loaded. On hand is the latest KEHE Stock Status report, all warehouses added together. Shipped units come from paid KEHE store orders; samples, $0 lines and retired SKUs never count, and 4-packs are counted as packs, like the stock report. Red is under ${SUPPLY_RED_UNDER} weeks, amber ${SUPPLY_RED_UNDER} to ${SUPPLY_AMBER_UP_TO}.`,
  red: `KEHE SKUs with under ${SUPPLY_RED_UNDER} weeks of supply.`,
  amber: `KEHE SKUs with ${SUPPLY_RED_UNDER} to ${SUPPLY_AMBER_UP_TO} weeks of supply.`,
  noSales: `KEHE SKUs with stock on hand but no store shipments in the last ${SUPPLY_WEEKS} weeks, so there is nothing to divide by.`,
  skus: "KEHE SKUs (UPCs) in the latest stock report, retired SKUs left out.",
  onHand: "Units on hand across every KEHE warehouse in the latest stock report. Cans and sticks are single units; 4-packs are packs.",
  avg: `Units shipped to stores in the last ${SUPPLY_WEEKS} weeks of KEHE orders, divided by ${SUPPLY_WEEKS}.`,
  weeks: "Units on hand ÷ average weekly units shipped.",
  distributor: `KEHE units on hand ÷ average weekly units shipped to stores over the last ${SUPPLY_WEEKS} weeks, all KEHE warehouses together. 4-packs are counted as packs. Red is under ${SUPPLY_RED_UNDER} weeks, amber ${SUPPLY_RED_UNDER} to ${SUPPLY_AMBER_UP_TO}. Details on Stock Status / Fill Rates.`,
  warehouse: "KEHE warehouses (DCs) holding stock, of those listing the SKU. KEHE order lines don't say which warehouse shipped them, so weeks of supply is for all KEHE warehouses together.",
} as const;

const LEVEL_BADGE: Record<SupplyLevel, string> = {
  red: "badge-bad",
  amber: "badge-warning",
  normal: "badge-good",
  "no-sales": "badge-neutral",
};

const LEVEL_LABEL: Record<SupplyLevel, string> = {
  red: "Under 2 wk",
  amber: "2 to 4 wk",
  normal: "Over 4 wk",
  "no-sales": "No recent sales",
};

/** The section at the top of Stock Status / Fill Rates. */
export function WeeksOfSupplySection({ result }: { result: SupplyResult }) {
  if (result.state === "no-database") return null;
  if (result.state === "error") {
    return (
      <Panel title="Weeks of supply" infoTip={SUPPLY_TIPS.panel}>
        <p className="text-sm text-hibiscus">{result.message}</p>
      </Panel>
    );
  }
  const data = result.data;
  const counts = supplyCounts(data.rows);
  return (
    <section aria-label="Weeks of supply" className="flex flex-col gap-4">
      <div className="tile-grid grid grid-cols-2 gap-x-3 md:grid-cols-4">
        <Tile label="Red SKUs" tip={SUPPLY_TIPS.red} value={formatCount(counts.red)} detail={`Under ${SUPPLY_RED_UNDER} weeks`} />
        <Tile
          label="Amber SKUs"
          tip={SUPPLY_TIPS.amber}
          value={formatCount(counts.amber)}
          detail={`${SUPPLY_RED_UNDER} to ${SUPPLY_AMBER_UP_TO} weeks`}
        />
        <Tile label="No recent sales" tip={SUPPLY_TIPS.noSales} value={formatCount(counts.noSales)} detail="SKUs with stock" />
        <Tile label="KEHE SKUs" tip={SUPPLY_TIPS.skus} value={formatCount(counts.total)} detail="In the stock report" />
      </div>
      <Panel
        title="Weeks of supply"
        infoTip={SUPPLY_TIPS.panel}
        csv={<TableCsv title="KEHE weeks of supply" />}
        action={
          <span className="badge badge-neutral">
            {data.stockDate ? `Stock ${formatDay(data.stockDate)}` : "No stock report"}
          </span>
        }
      >
        <SupplyNote data={data} />
        {data.rows.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No KEHE stock report yet, so there is nothing to show.</p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="data-table w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr>
                  <th scope="col">SKU</th>
                  <th scope="col">
                    <HeadTip label="Warehouse" tip={SUPPLY_TIPS.warehouse} />
                  </th>
                  <th scope="col" className="text-right">
                    <HeadTip label="On hand" tip={SUPPLY_TIPS.onHand} />
                  </th>
                  <th scope="col" className="text-right">
                    <HeadTip label="Avg weekly units" tip={SUPPLY_TIPS.avg} />
                  </th>
                  <th scope="col" className="text-right">
                    <HeadTip label="Weeks of supply" tip={SUPPLY_TIPS.weeks} />
                  </th>
                  <th scope="col">Stock data date</th>
                </tr>
              </thead>
              <tbody>
                {data.rows.map((row) => (
                  <tr key={row.upc}>
                    <td>
                      <span className="flex items-center gap-2.5">
                        {row.flavor ? <FlavorDot flavor={row.flavor} /> : null}
                        <span className="min-w-0">
                          <span className="block text-heading">{supplyName(row)}</span>
                          <span className="block text-xs text-muted">UPC {row.upc}</span>
                        </span>
                      </span>
                    </td>
                    <td className="text-muted">
                      {formatCount(row.warehousesWithStock)} of {formatCount(row.warehouses)} DCs
                    </td>
                    <td className="text-right tabular-nums">{formatCount(row.onHand)}</td>
                    <td className="text-right tabular-nums">{row.avgWeekly > 0 ? formatAvg(row.avgWeekly) : "0"}</td>
                    <td className="text-right">
                      <WeeksBadge row={row} />
                    </td>
                    <td className="text-muted">{data.stockDate ? formatDay(data.stockDate) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
    </section>
  );
}

function SupplyNote({ data }: { data: SupplySnapshot }) {
  return (
    <p className="text-sm text-muted">
      {data.salesThrough && data.salesFrom
        ? `Shipments from the ${SUPPLY_WEEKS} weeks of KEHE orders after ${formatDay(data.salesFrom)} through ${formatDay(data.salesThrough)}, the newest KEHE week loaded. `
        : "No KEHE store orders loaded yet. "}
      Only KEHE sends stock data; UNFI and the DSD partners don&apos;t, so they aren&apos;t shown.
      {data.skipped.length
        ? ` Left out (retired or not a product): ${data.skipped.map((row) => row.description).join(", ")}.`
        : ""}
    </p>
  );
}

/** A colored weeks-of-supply value, for this section and the KEHE distributor page. */
export function WeeksBadge({ row }: { row: SupplyRow }) {
  return (
    <span className={`badge ${LEVEL_BADGE[row.level]} tabular-nums`} title={LEVEL_LABEL[row.level]}>
      {formatWeeks(row.weeks)}
    </span>
  );
}

function formatAvg(value: number) {
  return value >= 100 ? formatCount(Math.round(value)) : (Math.round(value * 10) / 10).toFixed(1);
}

function Tile({ label, value, detail, tip }: { label: string; value: string; detail: string; tip: string }) {
  return (
    <div className="tile">
      <span className="tile-label flex items-center gap-1.5">
        {label}
        <InfoTip text={tip} ariaLabel={`How ${label} is counted`} />
      </span>
      <span className="tile-value block pt-1.5">{value}</span>
      <span className="mt-0.5 block text-xs text-muted">{detail}</span>
    </div>
  );
}

function HeadTip({ label, tip }: { label: string; tip: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      {label}
      <InfoTip text={tip} ariaLabel={`About ${label}`} />
    </span>
  );
}
