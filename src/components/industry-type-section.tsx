import type { ReactNode } from "react";
import { ScrollRegion } from "@/components/scroll-region";
import { industryChartSlices } from "@/components/industry-chart-slices";
import { IndustryPieChart } from "@/components/industry-pie-chart";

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
}: {
  rows: IndustryTypeRow[];
  countLabel: string;
  emptyMessage: string;
  renderTypeExtras?: (row: IndustryTypeRow) => ReactNode;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">{emptyMessage}</p>;

  const slices = industryChartSlices(rows);

  return (
    <>
      <IndustryPieChart slices={slices} />
      <div className="border-t border-line/70 pt-6">
        <ScrollRegion tall>
          <table className="sales-table w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr>
                <th className="pb-2">Type</th>
                <th className="pb-2">{countLabel}</th>
                <th className="pb-2">Revenue</th>
                <th className="pb-2">Share</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.type || "blank"}>
                  <td className="font-medium text-heading">
                    {row.type}
                    {renderTypeExtras?.(row)}
                  </td>
                  <td className="tabular">{row.accounts.toLocaleString()}</td>
                  <td className="tabular">{money(row.revenue)}</td>
                  <td className="tabular text-muted">{percent(row.share)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollRegion>
      </div>
    </>
  );
}

export function IndustryMonthlyTable({
  rows,
}: {
  rows: { type: string; locations: number; monthly: number }[];
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">No retailer revenue in this period.</p>;

  return (
    <ScrollRegion tall>
      <table className="sales-table w-full min-w-[520px] text-left text-sm">
        <thead>
          <tr>
            <th className="pb-2">Type</th>
            <th className="pb-2">Locations</th>
            <th className="pb-2">Per month</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.type}>
              <td className="font-medium text-heading">{row.type}</td>
              <td className="tabular">{row.locations.toLocaleString()}</td>
              <td className="tabular">{money(row.monthly)}</td>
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