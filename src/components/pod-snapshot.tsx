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
        <p className="text-xs font-medium uppercase tracking-[0.12em] text-muted">Points of distribution:</p>
        <p className="rounded-full border border-white bg-cream/70 px-2.5 py-0.5 text-xs font-medium text-muted">{periodLabel}</p>
      </div>
      <div className="grid w-full grid-cols-2 items-stretch gap-2 sm:flex sm:[&>*]:min-w-0 sm:[&>*]:flex-1">
        {podMetrics(pods).map((metric) => (
          <MetricKpiCard
            key={metric.label}
            className="min-w-0"
            variant="compact"
            label={metric.label}
            value={metric.value}
            delta={metric.delta}
            tone="flat"
            glyph={metric.glyph}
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
