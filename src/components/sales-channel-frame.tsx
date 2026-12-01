import type { ReactNode } from "react";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

/** Scopes Sales Overview markup so channel rim colors apply without client context. */
export function SalesChannelFrame({ channel, children }: { channel: ChannelKey; children: ReactNode }) {
  return (
    <div className="sales-channel-frame flex flex-col" data-channel={channel}>
      {children}
    </div>
  );
}