import type { ReactNode } from "react";
import { KpiCard } from "@/components/kpi-card";
import {
  TRACKED_CUSTOMER_TYPES,
  customerCountDelta,
  customerCountTone,
  customerTypeLabel,
  healthMetricInfo,
  isTrackedCustomerType,
  type HealthTypeRow,
} from "@/lib/sources/account-status";

export function lifetimeTypeCard(lifetime: number) {
  const label = "Lifetime";
  return (
    <KpiCard
      label={label}
      value={lifetime.toLocaleString()}
      delta="Ever ordered"
      tone="flat"
      flat
      variant="compact"
      hoverHighlight
      infoTip={healthMetricInfo(label)}
    />
  );
}

export function CustomerTypeSection({
  lifetime,
  types,
  periodLabel,
  leading,
  title = "Customer type",
}: {
  lifetime: number;
  types: HealthTypeRow[];
  periodLabel: string;
  leading?: ReactNode;
  title?: string;
}) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">{title}:</p>
        <p className="rounded-full border border-white bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</p>
      </div>
      <CustomerTypeCounts leading={leading ?? lifetimeTypeCard(lifetime)} types={types} />
    </div>
  );
}

export function CustomerTypeCounts({
  leading,
  types,
}: {
  leading?: ReactNode;
  types: HealthTypeRow[];
}) {
  const byLabel = new Map(types.map((row) => [customerTypeLabel(row.type), row]));
  const tracked = TRACKED_CUSTOMER_TYPES.map((type) => {
    const row = byLabel.get(type);
    return { type, count: row?.count ?? 0, priorCount: row?.priorCount ?? null };
  });
  const total = tracked.reduce((sum, row) => sum + row.count, 0);
  const priorTotal = tracked.every((row) => row.priorCount == null)
    ? null
    : tracked.reduce((sum, row) => sum + (row.priorCount ?? 0), 0);
  const rest = types.filter((row) => !isTrackedCustomerType(row.type));
  if (!leading && types.length === 0 && total === 0) {
    return <p className="text-sm text-muted">No accounts in this view.</p>;
  }
  return (
    <div className="grid grid-cols-2 items-stretch gap-2 sm:grid-cols-4 lg:grid-cols-6 xl:grid-cols-8 [grid-auto-rows:1fr]">
      <KpiCard
        label="Total customers"
        value={total.toLocaleString()}
        delta={customerCountDelta(total, priorTotal)}
        tone={customerCountTone(total, priorTotal)}
        flat
        variant="compact"
        hoverHighlight
        infoTip={healthMetricInfo("Total customers")}
      />
      {leading}
      {tracked.map((row) => (
        <KpiCard
          key={row.type}
          label={row.type}
          value={row.count.toLocaleString()}
          delta={customerCountDelta(row.count, row.priorCount)}
          tone={customerCountTone(row.count, row.priorCount, row.type === "At Risk Customer")}
          flat
          variant="compact"
          hoverHighlight
          infoTip={healthMetricInfo(row.type)}
        />
      ))}
      {rest.map((row) => {
        const label = customerTypeLabel(row.type);
        return (
          <KpiCard
            key={row.type}
            label={label}
            value={row.count.toLocaleString()}
            delta="Accounts"
            tone="flat"
            flat
            variant="compact"
            hoverHighlight
            infoTip={healthMetricInfo(row.type)}
          />
        );
      })}
    </div>
  );
}
