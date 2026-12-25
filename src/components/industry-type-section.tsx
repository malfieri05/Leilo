import type { ReactNode } from "react";
import type { IndustryMonthlyRow } from "@/lib/sources/sales-overview-shape";
import { IndustryDrillCell } from "@/components/industry-drill-cell";
import { industryChartSlices } from "@/components/industry-chart-slices";
import { IndustryChartSwitch } from "@/components/industry-chart-switch";
import { IndustryPieChart } from "@/components/industry-pie-chart";
import { ScrollRegion } from "@/components/scroll-region";

export type IndustryTypeRow = {
  type: string;
  accounts: number;
  revenue: number;
  share: number;
};

export function IndustryTypeSection({
  rows,
  countLabel,
  emptyMessage,
  renderTypeExtras,
  periodLabel,
  panelTitle,
  infoTip,
  maxSlices,
}: {
  rows: IndustryTypeRow[];
  countLabel: string;
  emptyMessage: string;
  renderTypeExtras?: (row: IndustryTypeRow) => ReactNode;
  periodLabel?: string;
  panelTitle?: string;
  infoTip?: string;
  /** Named slices before the remainder is grouped into Other. Direct shows five extra rows. */
  maxSlices?: number;
}) {
  const pie =
    rows.length === 0 ? (
      <p className="text-sm text-muted">{emptyMessage}</p>
    ) : (
      <IndustryPieChart slices={industryChartSlices(rows, maxSlices)} layout="panel" className="mb-0" />
    );
  const listRows = rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const aBlank = !a.row.type.trim() || a.row.type === "Needs a type";
      const bBlank = !b.row.type.trim() || b.row.type === "Needs a type";
      if (aBlank !== bBlank) return aBlank ? 1 : -1;
      return a.index - b.index;
    })
    .map((item) => item.row);
  const list =
    rows.length === 0 ? (
      <p className="text-sm text-muted">{emptyMessage}</p>
    ) : (
      <ScrollRegion tall>
        <table className="sales-table w-full min-w-[480px] text-center text-sm">
          <thead>
            <tr>
              <th className="pb-2">Type</th>
              <th className="pb-2 text-center">{countLabel}</th>
              <th className="pb-2 text-center">Revenue</th>
              <th className="pb-2 text-center">Share</th>
            </tr>
          </thead>
          <tbody>
            {listRows.map((row) => (
              <tr key={row.type || "blank"}>
                <td className="py-2 font-medium text-heading">
                  {row.type}
                  {renderTypeExtras?.(row)}
                </td>
                <td className="py-2 text-center tabular">
                  <IndustryDrillCell type={row.type} value={row.accounts} kind="accounts" />
                </td>
                <td className="py-2 text-center tabular">
                  <IndustryDrillCell type={row.type} value={row.revenue} kind="revenue" />
                </td>
                <td className="py-2 text-center tabular text-muted">{percent(row.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    );

  return (
    <IndustryChartSwitch
      title={panelTitle ?? "Revenue by Industry Type"}
      periodLabel={periodLabel}
      pie={pie}
      list={list}
      infoTip={infoTip}
    />
  );
}

export function IndustryMonthlyTable({
  rows,
}: {
  rows: IndustryMonthlyRow[];
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">No retailer revenue in this period.</p>;

  return (
    <ScrollRegion tall>
      <table className="sales-table w-full min-w-[560px] text-center text-sm">
        <thead>
          <tr>
            <th className="pb-2">Type</th>
            <th className="pb-2">Locations</th>
            <th className="pb-2">Avg monthly revenue</th>
            <th className="pb-2">AOV</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type}>
              <td className="font-medium text-heading">{row.type}</td>
              <td className="tabular">{row.locations.toLocaleString()}</td>
              <td className="tabular">
                {row.monthly == null ? <span className="text-muted">—</span> : money(row.monthly)}
                {row.tooEarly ? <span className="mt-0.5 block text-xs text-muted">{row.tooEarly.toLocaleString()} too early</span> : null}
              </td>
              <td className="tabular">{money(row.aov)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollRegion>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function percent(share: number) {
  return `${Math.round(share * 100)}%`;
}
