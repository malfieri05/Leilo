import type { ReactNode } from "react";
import { KpiCard } from "@/components/kpi-card";
import { customerTypeLabel } from "@/lib/sources/account-status";

export function lifetimeTypeCard(lifetime: number) {
  return (
    <KpiCard label="Lifetime" value={lifetime.toLocaleString()} delta="Ever ordered" tone="flat" flat variant="compact" />
  );
}

export function HubSpotTypeSection({
  lifetime,
  types,
}: {
  lifetime: number;
  types: { type: string; count: number }[];
}) {
  return (
    <div className="mt-4">
      <p className="mb-3 text-xs font-medium uppercase tracking-[0.12em] text-muted">HubSpot type</p>
      <CustomerTypeCounts leading={lifetimeTypeCard(lifetime)} types={types} />
    </div>
  );
}

export function CustomerTypeCounts({
  leading,
  types,
}: {
  leading?: ReactNode;
  types: { type: string; count: number }[];
}) {
  if (!leading && types.length === 0) {
    return <p className="text-sm text-muted">No accounts in this view.</p>;
  }
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {leading}
      {types.map((row) => (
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
