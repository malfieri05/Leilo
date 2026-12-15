import type { ReactNode } from "react";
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
}: {
  rows: IndustryTypeRow[];
  countLabel: string;
  emptyMessage: string;
  renderTypeExtras?: (row: IndustryTypeRow) => ReactNode;
  periodLabel?: string;
  panelTitle?: string;
}) {
  const pie =
    rows.length === 0 ? (
      <p className="text-sm text-muted">{emptyMessage}</p>
    ) : (
      <IndustryPieChart slices={industryChartSlices(rows)} layout="panel" className="mb-0" />
    );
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
            {rows.map((row) => (
              <tr key={row.type || "blank"}>
                <td className="py-2 font-medium text-heading">
                  {row.type}
                  {renderTypeExtras?.(row)}
                </td>
                <td className="py-2 text-center tabular">{row.accounts.toLocaleString()}</td>
                <td className="py-2 text-center tabular">{money(row.revenue)}</td>
                <td className="py-2 text-center tabular text-muted">{percent(row.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
    );

  return (
    <IndustryChartSwitch title={panelTitle ?? "Revenue by Industry Type"} periodLabel={periodLabel} pie={pie} list={list} />
  );
}

export function IndustryMonthlyTable({
  rows,
}: {
  rows: { type: string; locations: number; monthly: number; aov: number }[];
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">No retailer revenue in this period.</p>;

  return (
    <ScrollRegion tall>
      <table className="sales-table w-full min-w-[560px] text-center text-sm">
        <thead>
          <tr>
            <th className="pb-2">Type</th>
            <th className="pb-2">Locations</th>
            <th className="pb-2">Per month</th>
            <th className="pb-2">AOV</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type}>
              <td className="font-medium text-heading">{row.type}</td>
              <td className="tabular">{row.locations.toLocaleString()}</td>
              <td className="tabular">{money(row.monthly)}</td>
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
