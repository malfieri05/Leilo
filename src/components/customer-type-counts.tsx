import type { ReactNode } from "react";
import { KpiCard } from "@/components/kpi-card";
import {
  TRACKED_CUSTOMER_TYPES,
  customerCountDelta,
  customerCountTone,
  customerTypeLabel,
  isTrackedCustomerType,
  type HealthTypeRow,
} from "@/lib/sources/account-status";

export function lifetimeTypeCard(lifetime: number) {
  return (
    <KpiCard label="Lifetime" value={lifetime.toLocaleString()} delta="Ever ordered" tone="flat" flat variant="compact" />
  );
}

export function CustomerTypeSection({
  lifetime,
  types,
}: {
  lifetime: number;
  types: HealthTypeRow[];
}) {
  return (
    <div className="mt-4">
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.12em] text-muted">Customer type</p>
      <CustomerTypeCounts leading={lifetimeTypeCard(lifetime)} types={types} />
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
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      <KpiCard
        label="Total customers"
        value={total.toLocaleString()}
        delta={customerCountDelta(total, priorTotal)}
        tone={customerCountTone(total, priorTotal)}
        flat
        variant="compact"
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
        />
      ))}
      {rest.map((row) => (
        <KpiCard
          key={row.type}
          label={customerTypeLabel(row.type)}
          value={row.count.toLocaleString()}
          delta="Accounts"
          tone="flat"
          flat
          variant="compact"
        />
      ))}
    </div>
  );
}
