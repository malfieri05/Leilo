"use client";

import type { ReactNode } from "react";
import { SalesChannelProvider } from "@/components/sales-channel-context";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

export function SalesChannelScope({ channel, children }: { channel: ChannelKey; children: ReactNode }) {
  return <SalesChannelProvider channel={channel}>{children}</SalesChannelProvider>;
}