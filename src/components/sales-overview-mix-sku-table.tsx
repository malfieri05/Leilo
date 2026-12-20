"use client";

import { useSalesMetric } from "@/components/sales-metric-scope";
import { formatMoney as money } from "@/lib/format/money";
import { flavorColor } from "@/lib/flavor-color";

export function SalesOverviewMixSkuTable({
  rows,
  total,
}: {
  rows: { sku: string; revenue: number }[];
  total: number;
}) {
  const sales = useSalesMetric();
  return (
    <table className="sales-table w-full text-center text-sm">
      <thead>
        <tr>
          <th className="pb-2">SKU</th>
          <th className="pb-2">Revenue</th>
          <th className="pb-2">Share</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const portion = total > 0 ? row.revenue / total : 0;
          const color = flavorColor(row.sku);
          return (
            <tr key={row.sku}>
              <td className="font-medium text-heading">{row.sku}</td>
              <td className="tabular text-ink">
                {sales ? (
                  <button
                    type="button"
                    className="cursor-pointer underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
                    onClick={() =>
                      sales.openMetric({
                        metric: "sku-revenue",
                        title: row.sku,
                        tileValue: row.revenue,
                        tileKind: "money",
                        segment: row.sku,
                      })
                    }
                  >
                    {money(row.revenue)}
                  </button>
                ) : (
                  money(row.revenue)
                )}
              </td>
              <td>
                <div className="flex flex-col gap-1">
                  <span className="tabular text-muted">{share(row.revenue, total)}</span>
                  {portion > 0 ? (
                    <span className="h-1 w-full max-w-[7rem] overflow-hidden rounded-full bg-heading/[0.06]">
                      <span
                        className={`block h-full rounded-full ${color ? "" : "bg-purple/80"}`}
                        style={{
                          width: `${Math.min(100, Math.round(portion * 1000) / 10)}%`,
                          backgroundColor: color ?? undefined,
                        }}
                      />
                    </span>
                  ) : null}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function share(part: number, whole: number) {
  if (whole <= 0) return "—";
  return `${Math.round((part / whole) * 100)}%`;
}
