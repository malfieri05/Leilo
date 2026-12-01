"use client";

import { createContext, useContext, type ReactNode } from "react";
import { channelAccent, salesNeutralContentBorder } from "@/lib/sales-channel-theme";
import type { ChannelKey } from "@/lib/sources/sales-overview-model";

const SalesChannelContext = createContext<ChannelKey | null>(null);

/** Returned from the hook when Sales Overview body is not wrapped in a provider. */
export const salesContentBorderFallback = "";

export function SalesChannelProvider({ channel, children }: { channel: ChannelKey; children: ReactNode }) {
  return <SalesChannelContext.Provider value={channel}>{children}</SalesChannelContext.Provider>;
}

export function useSalesChannel(): ChannelKey | null {
  return useContext(SalesChannelContext);
}

export function useSalesContentChrome(): string {
  const channel = useContext(SalesChannelContext);
  if (!channel) return salesContentBorderFallback;
  return channelAccent(channel).contentChrome;
}

export function resolveSalesContentBorder(chrome: string, neutralClass = salesNeutralContentBorder): string {
  if (chrome) return chrome;
  return `border ${neutralClass}`;
}