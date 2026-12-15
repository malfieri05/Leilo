import type { ReactNode } from "react";
import { KpiCard } from "@/components/kpi-card";
import {
  ACTIVE_DISTRIBUTOR_INDUSTRIES,
  HEALTH_HIDDEN_TYPES,
  HEALTH_STORED_SLOTS,
  TRACKED_CUSTOMER_TYPES,
  customerCountDelta,
  customerCountTone,
  customerTypeLabel,
  healthMetricInfo,
  isTrackedCustomerType,
  type HealthTypeRow,
} from "@/lib/sources/account-status";
import type { ActiveDistributorBreakdown } from "@/lib/sources/channel-trends";

export function lifetimeTypeCard(lifetime: number) {
  const label = "Lifetime accounts";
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
  activeDistributors,
}: {
  lifetime: number;
  types: HealthTypeRow[];
  periodLabel: string;
  leading?: ReactNode;
  title?: string;
  activeDistributors?: ActiveDistributorBreakdown;
}) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">{title}:</p>
        <p className="rounded-full border border-white bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</p>
      </div>
      <CustomerTypeCounts
        leading={leading ?? lifetimeTypeCard(lifetime)}
        types={types}
        activeDistributors={activeDistributors}
      />
    </div>
  );
}

/** Full-width KPI rows so Location + Distribution snapshots share the same right edge. */
function SnapshotRow({ children }: { children: ReactNode }) {
  return (
    <div className="grid w-full grid-cols-2 items-stretch gap-2 sm:flex sm:[&>*]:min-w-0 sm:[&>*]:flex-1">
      {children}
    </div>
  );
}

export function CustomerTypeCounts({
  leading,
  types,
  activeDistributors,
}: {
  leading?: ReactNode;
  types: HealthTypeRow[];
  activeDistributors?: ActiveDistributorBreakdown;
}) {
  const byLabel = new Map(types.map((row) => [customerTypeLabel(row.type), row]));
  const tracked = TRACKED_CUSTOMER_TYPES.map((type) => {
    const row = byLabel.get(type);
    return { type, count: row?.count ?? 0, priorCount: row?.priorCount ?? null };
  });
  const storedSlots = HEALTH_STORED_SLOTS.map((type) => {
    const row = byLabel.get(type);
    return { type, count: row?.count ?? 0, priorCount: row?.priorCount ?? null };
  });
  const total = tracked.reduce((sum, row) => sum + row.count, 0);
  const priorTotal = tracked.every((row) => row.priorCount == null)
    ? null
    : tracked.reduce((sum, row) => sum + (row.priorCount ?? 0), 0);
  const rest = types.filter((row) => {
    const label = customerTypeLabel(row.type);
    if (isTrackedCustomerType(row.type)) return false;
    if ((HEALTH_STORED_SLOTS as readonly string[]).includes(label)) return false;
    if ((HEALTH_HIDDEN_TYPES as readonly string[]).includes(label)) return false;
    return true;
  });
  if (!leading && types.length === 0 && total === 0 && !activeDistributors) {
    return <p className="text-sm text-muted">No accounts in this view.</p>;
  }
  return (
    <div className="space-y-3">
      <SnapshotRow>
        {leading}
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
        {tracked.map((row) => (
          <KpiCard
            key={row.type}
            label={shortHealthLabel(row.type)}
            value={row.count.toLocaleString()}
            delta={customerCountDelta(row.count, row.priorCount)}
            tone={customerCountTone(row.count, row.priorCount, row.type === "At Risk Customer")}
            flat
            variant="compact"
            hoverHighlight
            infoTip={healthMetricInfo(row.type)}
          />
        ))}
        {storedSlots.map((row) => (
          <KpiCard
            key={row.type}
            label={shortHealthLabel(row.type)}
            value={row.count > 0 ? row.count.toLocaleString() : "—"}
            delta={row.count > 0 ? customerCountDelta(row.count, row.priorCount) : "HubSpot type"}
            tone="flat"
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
      </SnapshotRow>
      {activeDistributors ? <DistributionSnapshotCards breakdown={activeDistributors} /> : null}
    </div>
  );
}

function DistributionSnapshotCards({ breakdown }: { breakdown: ActiveDistributorBreakdown }) {
  const byIndustry = new Map(breakdown.industries.map((row) => [row.industry, row.count]));
  const slots = ACTIVE_DISTRIBUTOR_INDUSTRIES.map((industry) => ({
    industry,
    count: byIndustry.get(industry) ?? 0,
  }));
  const syncLabel = breakdown.syncedAt ? `HubSpot synced ${formatSyncWhen(breakdown.syncedAt)}` : "HubSpot company Type";
  return (
    <div>
      <div className="mb-2 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Distribution snapshot</p>
        <p className="text-xs text-muted">{syncLabel}</p>
      </div>
      <SnapshotRow>
        <KpiCard
          label="Active distributors"
          value={breakdown.total.toLocaleString()}
          delta="HubSpot type"
          tone="flat"
          flat
          variant="compact"
          hoverHighlight
          infoTip={healthMetricInfo("Active distributors")}
        />
        {slots.map((row) => (
          <KpiCard
            key={row.industry}
            label={shortDistributorIndustryLabel(row.industry)}
            value={row.count.toLocaleString()}
            delta="HubSpot type"
            tone="flat"
            flat
            variant="compact"
            hoverHighlight
            infoTip={healthMetricInfo(row.industry)}
          />
        ))}
        <KpiCard
          label="Past Distributor"
          value={breakdown.pastDistributor > 0 ? breakdown.pastDistributor.toLocaleString() : "—"}
          delta="HubSpot type"
          tone="flat"
          flat
          variant="compact"
          hoverHighlight
          infoTip={healthMetricInfo("Past Distributor")}
        />
      </SnapshotRow>
    </div>
  );
}

function formatSyncWhen(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function shortDistributorIndustryLabel(industry: string) {
  if (industry === "Regional Distributor") return "Regional distributors";
  if (industry === "Smoke Shop Cash and Carry/Distributor") return "Smoke shop C&C / distributors";
  if (industry === "Independent Distributor") return "Independent distributors";
  if (industry === "Mainline Distributor") return "Mainline distributors";
  return industry;
}

function shortHealthLabel(type: string) {
  if (type === "Key Customer") return "Key";
  if (type === "Mature Customer") return "Mature";
  if (type === "New Customer") return "New";
  if (type === "At Risk Customer") return "At Risk";
  if (type === "Past Customer") return "Past Customer";
  return type;
}
