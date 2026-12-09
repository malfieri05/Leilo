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
  trend,
  periodLabel,
  panelTitle,
}: {
  rows: IndustryTypeRow[];
  countLabel: string;
  emptyMessage: string;
  renderTypeExtras?: (row: IndustryTypeRow) => ReactNode;
  /** Time-series chart. When set, the panel header toggles Pie and Bar. Pie is the default. */
  trend?: ReactNode;
  periodLabel?: string;
  panelTitle?: string;
}) {
  const pie =
    rows.length === 0 ? (
      <p className="text-sm text-muted">{emptyMessage}</p>
    ) : (
      <IndustryPieChart slices={industryChartSlices(rows)} />
    );
  const table =
    rows.length === 0 ? null : (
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
    );

  if (!trend) {
    return (
      <>
        {pie}
        {table}
      </>
    );
  }

  return (
    <IndustryChartSwitch title={panelTitle ?? "Breakdown"} periodLabel={periodLabel} pie={pie} bar={trend}>
      {table}
    </IndustryChartSwitch>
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