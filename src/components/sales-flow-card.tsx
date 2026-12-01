"use client";

import { resolveSalesContentBorder, useSalesContentChrome } from "@/components/sales-channel-context";
import type { DistributorFlowRow } from "@/lib/sources/sales-to-through";
import type { RegionKey, ResolvedPeriod } from "@/lib/sources/sales-overview-model";

export function SalesFlowCard({
  label,
  row,
  period,
  region,
  kind,
}: {
  label: string;
  row: DistributorFlowRow;
  period: ResolvedPeriod;
  region: RegionKey;
  kind: "to" | "through";
}) {
  const borderClass = resolveSalesContentBorder(useSalesContentChrome(), "border-line/85");
  const revenue = kind === "to" ? row.salesTo.revenue : row.salesThrough.revenue;
  const prior = kind === "to" ? row.salesTo.priorRevenue : row.salesThrough.priorRevenue;
  const detail =
    kind === "to"
      ? row.salesTo.orders > 0
        ? `${row.salesTo.orders.toLocaleString()} invoice${row.salesTo.orders === 1 ? "" : "s"}`
        : region !== "nationwide"
          ? "Not split by retailer state"
          : "No invoices in this period"
      : row.salesThrough.retailers > 0
        ? `${row.salesThrough.retailers.toLocaleString()} retailer${row.salesThrough.retailers === 1 ? "" : "s"}`
        : "No retailer sales in this period";

  return (
    <div className={`sales-channel-bordered rounded-xl bg-cream/25 px-4 py-4 sm:px-5 sm:py-5 ${borderClass}`}>
      <p className="text-xs font-medium text-muted">
        <span className="mr-1.5 text-sky" aria-hidden>
          {kind === "to" ? "→" : "⋯"}
        </span>
        {label}
      </p>
      <p className="mt-2 font-display text-2xl text-heading sm:text-3xl">{money(revenue)}</p>
      <PriorCompare current={revenue} prior={prior} period={period} className="mt-2 text-sm" />
      <p className="mt-2 text-sm text-muted">{detail}</p>
    </div>
  );
}

function PriorCompare({
  current,
  prior,
  period,
  className,
}: {
  current: number;
  prior: number | null;
  period: ResolvedPeriod;
  className?: string;
}) {
  if (prior == null || !period.from) return null;
  const label = priorDelta(current, prior);
  const tone = deltaTone(current, prior);
  const toneClass = tone === "up" ? "text-[#2f6b4f]" : tone === "down" ? "text-hibiscus" : "text-muted";
  return <p className={`${className ?? ""} ${toneClass}`.trim()}>{label}</p>;
}

function priorDelta(current: number, prior: number) {
  if (prior === 0) return "No prior-year revenue";
  const change = Math.round(((current - prior) / prior) * 100);
  const sign = change > 0 ? "+" : "";
  return `${sign}${change}% vs last year (${money(prior)})`;
}

function deltaTone(current: number, prior: number | null): "up" | "down" | "flat" {
  if (prior == null || prior === 0 || current === prior) return "flat";
  return current > prior ? "up" : "down";
}

function money(value: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(value);
}