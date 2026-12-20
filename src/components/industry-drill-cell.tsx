"use client";

import { useSalesMetric } from "@/components/sales-metric-scope";
import { formatMoney } from "@/lib/format/money";

export function IndustryDrillCell({
  type,
  value,
  kind,
}: {
  type: string;
  value: number;
  kind: "accounts" | "revenue";
}) {
  const sales = useSalesMetric();
  const label = kind === "accounts" ? value.toLocaleString() : formatMoney(value);
  if (!sales) return <span>{label}</span>;
  return (
    <button
      type="button"
      className="cursor-pointer underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none"
      onClick={() =>
        sales.openMetric({
          metric: kind === "accounts" ? "industry-accounts" : "industry-revenue",
          title: type,
          tileValue: value,
          tileKind: kind === "accounts" ? "count" : "money",
          segment: type,
        })
      }
    >
      {label}
    </button>
  );
}
