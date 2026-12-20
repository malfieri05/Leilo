"use client";

import { useSalesMetric } from "@/components/sales-metric-scope";

export function ChannelRevenueValue({
  label,
  value,
  amount,
  metric,
}: {
  label: string;
  value: string;
  amount?: number;
  metric: "channel-revenue" | "channel-through";
}) {
  const sales = useSalesMetric();
  const className = "font-display text-[1.85rem] tabular-nums leading-none text-heading sm:text-[2.15rem]";
  if (!sales || amount == null) return <p className={className}>{value}</p>;
  return (
    <button
      type="button"
      className={`${className} cursor-pointer text-left underline-offset-2 hover:underline focus-visible:underline focus-visible:outline-none`}
      onClick={() => sales.openMetric({ metric, title: label, tileValue: amount, tileKind: "money" })}
    >
      {value}
    </button>
  );
}
