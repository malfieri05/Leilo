"use client";

import { useSalesMetric } from "@/components/sales-metric-scope";
import { formatMoney } from "@/lib/format/money";

export function SkuRevenueValue({ sku, revenue }: { sku: string; revenue: number }) {
  const sales = useSalesMetric();
  const label = formatMoney(revenue);
  if (!sales) return <span className="tabular">{label}</span>;
  return (
    <button
      type="button"
      className="cursor-pointer tabular underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
      onClick={() =>
        sales.openMetric({
          metric: "sku-revenue",
          title: sku,
          tileValue: revenue,
          tileKind: "money",
          segment: sku,
        })
      }
    >
      {label}
    </button>
  );
}
