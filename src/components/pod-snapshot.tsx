import { MetricKpiCard } from "@/components/metric-kpi-card";
import { podMetrics } from "@/lib/pod-metrics";
import type { ChannelPods } from "@/lib/sources/channel-pods";

/**
 * Sales overview: Can, Kava powder, Kava extract and Kava flakes PODs across ordering LOCATIONS for the period and
 * region. Each tile opens the list by location. The four are never added together.
 */
export function PodSnapshot({ pods, periodLabel }: { pods: ChannelPods; periodLabel: string }) {
  return (
    <div className="mt-4">
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <p className="text-xs uppercase text-muted">Points of distribution:</p>
        <p className="badge badge-neutral">{periodLabel}</p>
      </div>
      {/* Two a line on phones and tablets, so the POD labels are not cut off. */}
      <div className="grid w-full grid-cols-2 items-stretch gap-2 lg:flex lg:[&>*]:min-w-0 lg:[&>*]:flex-1">
        {podMetrics(pods).map((metric) => (
          <MetricKpiCard
            key={metric.label}
            className="min-w-0"
            variant="compact"
            label={metric.label}
            value={metric.value}
            delta={metric.delta}
            tone="flat"
            infoTip={metric.infoTip}
            metric={metric.pods.metric}
            title={`${metric.label} by location`}
            tileValue={metric.pods.count}
            tileKind="count"
          />
        ))}
      </div>
    </div>
  );
}
