import type { ReactNode } from "react";
import { MetricKpiCard } from "@/components/metric-kpi-card";
import type { MetricKey } from "@/lib/metric-records-model";
import {
  ACTIVE_DISTRIBUTOR_INDUSTRIES,
  HEALTH_HIDDEN_TYPES,
  HEALTH_STORED_SLOTS,
  TOTAL_CUSTOMER_LOCATIONS,
  TRACKED_CUSTOMER_TYPES,
  customerCountDelta,
  customerCountTone,
  channelHealthMetricInfo,
  customerTypeLabel,
  healthMetricInfo,
  isTrackedCustomerType,
  type HealthTypeRow,
} from "@/lib/sources/account-status-model";
import type { ChannelOrderingMethod } from "@/lib/sources/channel-trends";
import type { ActiveDistributorBreakdown } from "@/lib/sources/channel-trends";

export function lifetimeTypeCard(lifetime: number) {
  const label = "Lifetime locations";
  return (
    <MetricKpiCard
      metric="lifetime"
      title={label}
      tileValue={lifetime}
      tileKind="count"
      label={label}
      value={lifetime.toLocaleString()}
      delta="Locations that have ordered"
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
  orderingMethod,
}: {
  lifetime: number;
  types: HealthTypeRow[];
  periodLabel: string;
  leading?: ReactNode;
  title?: string;
  activeDistributors?: ActiveDistributorBreakdown;
  orderingMethod?: ChannelOrderingMethod;
}) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-xs uppercase text-muted">{title}:</p>
        <p className="badge badge-neutral">{periodLabel}</p>
      </div>
      <CustomerTypeCounts
        leading={leading ?? lifetimeTypeCard(lifetime)}
        types={types}
        activeDistributors={activeDistributors}
        orderingMethod={orderingMethod}
      />
    </div>
  );
}

/**
 * Full-width KPI rows so Location + Distribution snapshots share the same right edge. Two tiles a line on phones and
 * tablets, four from 1024px and one line from 1536px, so a label such as LOCATIONS is never cut off.
 */
function SnapshotRow({ children }: { children: ReactNode }) {
  return (
    <div className="grid w-full grid-cols-2 items-stretch gap-2 lg:grid-cols-4 min-[1536px]:flex min-[1536px]:[&>*]:min-w-0 min-[1536px]:[&>*]:flex-1">
      {children}
    </div>
  );
}

export function CustomerTypeCounts({
  leading,
  types,
  activeDistributors,
  orderingMethod,
}: {
  leading?: ReactNode;
  types: HealthTypeRow[];
  activeDistributors?: ActiveDistributorBreakdown;
  orderingMethod?: ChannelOrderingMethod;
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
  const metricInfo = (label: string) =>
    orderingMethod ? channelHealthMetricInfo(label, orderingMethod) : healthMetricInfo(label);
  const rest = types.filter((row) => {
    const label = customerTypeLabel(row.type);
    if (isTrackedCustomerType(row.type)) return false;
    if ((HEALTH_STORED_SLOTS as readonly string[]).includes(label)) return false;
    if ((HEALTH_HIDDEN_TYPES as readonly string[]).includes(label)) return false;
    return true;
  });
  if (!leading && types.length === 0 && total === 0 && !activeDistributors) {
    return <p className="text-sm text-muted">No locations in this view.</p>;
  }
  return (
    <div className="space-y-3">
      <SnapshotRow>
        {leading}
        <MetricKpiCard
          metric="total-customers"
          title={TOTAL_CUSTOMER_LOCATIONS}
          tileValue={total}
          tileKind="count"
          label={TOTAL_CUSTOMER_LOCATIONS}
          value={total.toLocaleString()}
          delta={customerCountDelta(total, priorTotal)}
          tone={customerCountTone(total, priorTotal)}
          flat
          variant="compact"
          hoverHighlight
          infoTip={metricInfo(TOTAL_CUSTOMER_LOCATIONS)}
        />
        {tracked.map((row) => (
          <MetricKpiCard
            key={row.type}
            metric={trackedMetric(row.type)}
            title={row.type}
            tileValue={row.count}
            tileKind="count"
            label={shortHealthLabel(row.type)}
            value={row.count.toLocaleString()}
            delta={customerCountDelta(row.count, row.priorCount)}
            tone={customerCountTone(row.count, row.priorCount, row.type === "At Risk Customer")}
            flat
            variant="compact"
            hoverHighlight
            infoTip={metricInfo(row.type)}
          />
        ))}
        {storedSlots.map((row) => (
          <MetricKpiCard
            key={row.type}
            metric="past-customer"
            title={row.type}
            tileValue={row.count}
            tileKind="count"
            label={shortHealthLabel(row.type)}
            value={row.count > 0 ? row.count.toLocaleString() : "—"}
            delta={row.count > 0 ? customerCountDelta(row.count, row.priorCount) : "HubSpot type"}
            tone="flat"
            flat
            variant="compact"
            hoverHighlight
            infoTip={metricInfo(row.type)}
          />
        ))}
        {rest.map((row) => {
          const label = customerTypeLabel(row.type);
          return (
            <MetricKpiCard
              key={row.type}
              metric="health-type"
              title={label}
              tileValue={row.count}
              tileKind="count"
              segment={label}
              label={label}
              value={row.count.toLocaleString()}
              delta="Locations"
              tone="flat"
              flat
              variant="compact"
              hoverHighlight
              infoTip={metricInfo(row.type)}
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
        <p className="text-xs uppercase text-muted">Distribution snapshot</p>
        <p className="text-xs text-muted">{syncLabel}</p>
      </div>
      <SnapshotRow>
        <MetricKpiCard
          metric="active-distributors"
          title="Active distributors"
          tileValue={breakdown.total}
          tileKind="count"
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
          <MetricKpiCard
            key={row.industry}
            metric="distributor-industry"
            title={row.industry}
            tileValue={row.count}
            tileKind="count"
            segment={row.industry}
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
        <MetricKpiCard
          metric="past-distributor"
          title="Past Distributor"
          tileValue={breakdown.pastDistributor}
          tileKind="count"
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

function trackedMetric(type: string): MetricKey {
  if (type === "Key Customer") return "key";
  if (type === "Mature Customer") return "mature";
  if (type === "New Customer") return "new";
  return "at-risk";
}

function shortHealthLabel(type: string) {
  if (type === "Key Customer") return "Key locations";
  if (type === "Mature Customer") return "Mature locations";
  if (type === "New Customer") return "New locations";
  if (type === "At Risk Customer") return "At Risk locations";
  if (type === "Past Customer") return "Past customer locations";
  return type;
}
