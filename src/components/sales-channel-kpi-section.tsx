import { KpiCard } from "@/components/kpi-card";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

type Metric = {
  label: string;
  value: string;
  delta: string;
  tone: "up" | "down" | "flat";
  glyph?: string;
  share?: number | null;
};

export function SalesChannelKpiSection({
  channel,
  sectionTitle = "Summary",
  primary,
  metrics,
}: {
  channel: ChannelKey;
  sectionTitle?: string;
  primary: Metric;
  metrics: Metric[];
}) {
  const accent = channelAccent(channel);
  return (
    <div className={`ark-surface ark-surface-flat rounded-2xl border border-line/90 p-4 sm:p-5 ${accent.chromeBorder}`}>
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2 border-b border-line/70 pb-3">
        <h3 className="font-display text-lg text-heading">{sectionTitle}</h3>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${accent.chip}`}>{channelLabel(channel)}</span>
      </div>
      <KpiCard
        variant="hero"
        flat
        accent={channel}
        shareBarClass={accent.bar}
        label={primary.label}
        value={primary.value}
        delta={primary.delta}
        tone={primary.tone}
      />
      {metrics.length > 0 ? (
        <div className={`mt-4 grid gap-3 sm:grid-cols-2 ${metrics.length > 4 ? "xl:grid-cols-4" : "xl:grid-cols-3"}`}>
          {metrics.map((metric) => (
            <KpiCard
              key={metric.label}
              flat
              shareBarClass={accent.bar}
              label={metric.label}
              value={metric.value}
              delta={metric.delta}
              tone={metric.tone}
              share={metric.share}
              glyph={metric.glyph}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

function channelLabel(channel: ChannelKey) {
  if (channel === "all") return "All methods";
  if (channel === "direct") return "Direct";
  if (channel === "kehe") return "KEHE";
  if (channel === "dsd") return "DSD";
  return "UNFI";
}