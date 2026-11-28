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
      <div className="border-t border-line pt-6">
      <ScrollRegion tall>
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead className="text-xs uppercase tracking-[0.12em] text-muted">
            <tr>
              <th className="pb-3 font-medium">Type</th>
              <th className="pb-3 font-medium">{countLabel}</th>
              <th className="pb-3 font-medium">Revenue</th>
              <th className="pb-3 font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.type || "blank"} className="border-t border-line align-top">
                <td className="py-3 font-medium">
                  {row.type}
                  {renderTypeExtras?.(row)}
                </td>
                <td className="py-3">{row.accounts.toLocaleString()}</td>
                <td className="py-3">{money(row.revenue)}</td>
                <td className="py-3">{percent(row.share)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollRegion>
      </div>
    </>
  );
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}

function percent(share: number) {
  return `${Math.round(share * 100)}%`;
}