import type { ReactNode } from "react";
import { channelAccent } from "@/lib/sales-channel-theme";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

export function SalesChannelSynopsis({
  channel,
  meta,
  tip,
}: {
  channel: ChannelKey;
  meta?: ReactNode;
  tip?: ReactNode;
}) {
  const accent = channelAccent(channel);
  if (!meta && !tip) return null;
  return (
    <div className="flex flex-col gap-3">
      {meta ? (
        <p className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${accent.metaBox}`}>{meta}</p>
      ) : null}
      {tip ? <div className={`rounded-xl border px-4 py-3 text-sm leading-relaxed ${accent.tipBox}`}>{tip}</div> : null}
    </div>
  );
}